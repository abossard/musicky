import { bpmText } from '../../../../core/bars';
import { reasonsFor } from '../../../../core/reasons';
import type { TrackId } from '../../../../core/types';
import { watchGestures, type Point } from '../../../gestures';
import { bringIn, coverSize, curveBetween, distanceTo, footHeight, fullView, moveBy, roomIn, TITLE, toRiver, toScreen, towards, type Camera, type Size } from './camera';
import { contentOf, energyToWish, waysFrom, type Content, type RiverSong, type SetData, type Way } from './content';
import { ALL, songIn, type Focus, type FocusEvent } from './focus';
import { FREE, landingAt, nextHand, type Hand, type Landing, type Thing } from './hand';
import { energyAt, layoutRiver, placeNew, type Layout, type Place } from './layout';
import { paint, wishPlace } from './painter';
import { createPictures } from './pictures';
import { createTag, type TagText } from './tag';
import { createWater } from './water';

export interface RiverData extends SetData {
  focus: Focus;
  /** The songs that can come after the song in focus, the best first. */
  ways: TrackId[];
  chosen: ReadonlySet<TrackId>;
  /** The energy line of the wish. */
  wish: number[];
  isShaping: boolean;
}

export interface StageEvents {
  onFocus(event: FocusEvent): void;
  onOpen(song: TrackId): void;
  onLink(from: TrackId, to: TrackId): void;
  /** The songs go to this phase, to this place on the route. `aside`: they stay aside. */
  onMove(songs: TrackId[], landing: Landing, aside: boolean): void;
  onChoose(songs: TrackId[]): void;
  onWish(energy: number[], isDone: boolean): void;
}

export interface Stage {
  show(data: RiverData): void;
  showAll(): void;
  /** The song under the pointer. */
  pointed(): TrackId | null;
  /** The hand lets go, and nothing changes. False when the hand is empty. */
  cancel(): boolean;
  dispose(): void;
}

/** A view that is not wider than this shows the river from top to bottom. */
const NARROW = 640;
const MOVE_TIME = 320;
/** With so few songs, there is space for all new songs that can come next. */
const FEW_SONGS = 6;
const ROUTE_REACH = 9;
const LINK_REACH = 6;
const DOUBLE_TAP_ZOOM = 1.9;
/** In this distance from the edge, the view moves with the hand. In pixels, and in pixels for each millisecond. */
const EDGE = { size: 40, speed: 0.55 };

const stillness = matchMedia('(prefers-reduced-motion: reduce)');
const nameOf = (song?: RiverSong) => song?.title ?? '';

/** The river on the screen. It draws at most once for each frame, and React does not take part in a gesture. */
export function createStage(canvas: HTMLCanvasElement, tagElement: HTMLElement, on: StageEvents): Stage {
  const water = createWater();
  const pictures = createPictures(refresh);
  const tag = createTag(tagElement);

  let data: RiverData | null = null;
  let content: Content = { phases: [], songs: [], byId: new Map(), lines: [], waysInto: [], energies: [], map: { phases: [], songs: [], links: [] } };
  let ways: Way[] = [];
  let size: Size = { width: canvas.clientWidth, height: canvas.clientHeight };
  /** The layout belongs to the largest view in this window. A panel beside the river does not move the songs. */
  let full = { ...size, window: '' };
  let layout: Layout = { places: new Map(), areas: [], bands: [], length: 1, height: 1 };
  let places = new Map<TrackId, Place>();
  /** The times of the songs on the route, for the energy line. They stay while the hand pulls the line. */
  let wishTimes: number[] = [];
  let move: { from: Map<TrackId, Place>; to: Map<TrackId, Place>; start: number } | null = null;

  let camera: Camera = { x: 0, y: 0, zoom: 1, upright: false };
  let goal: Camera | null = null;
  /** The person did not move the view, so it always shows the full river. */
  let isFull = true;
  /** The view moved only to show the focus. When the focus goes away, it shows the full river again. */
  let comesBack = false;

  let hand: Hand = FREE;
  let match: Map<TrackId, number> | null = null;
  let pointer: { at: Point; isFinger: boolean; adds: boolean } | null = null;
  let over: TrackId | null = null;
  let frame = 0;
  let before = 0;

  function refresh() {
    frame ||= requestAnimationFrame(draw);
  }

  function draw(now: number) {
    frame = 0;
    const passed = Math.min(50, now - before);
    before = now;
    if (move) {
      const share = Math.min(1, Math.max(0, (now - move.start) / MOVE_TIME));
      const soft = 1 - (1 - share) ** 3;
      const { from, to } = move;
      places = share === 1 ? to : new Map([...to].map(([id, p]) => [id, between(from.get(id) ?? p, p, soft)]));
      if (share === 1) move = null;
      water.draw(content, layout, places, camera.upright);
    }
    if (goal) {
      camera = towards(camera, goal, 1 - Math.exp(-passed / 70));
      if (Math.hypot(camera.x - goal.x, camera.y - goal.y) < 0.4 && Math.abs(camera.zoom / goal.zoom - 1) < 0.001) [camera, goal] = [goal, null];
    }
    const pushed = pushAtEdge(passed);
    if (size.width && size.height && data) paint(canvas, size, camera, { content, layout, places, focus: data.focus, ways, chosen: data.chosen, hand, match, wish: data.wish, wishTimes, isShaping: data.isShaping }, water, pictures);
    if (move || goal || pushed) refresh();
  }

  /** With something in the hand near the edge, the view goes on in this direction. */
  function pushAtEdge(passed: number): boolean {
    if (!pointer || hand.is === 'free' || hand.is === 'wish' || (hand.is === 'song' && !hand.far)) return false;
    const push = (value: number, room: number) => (value < EDGE.size ? 1 : value > room - EDGE.size ? -1 : 0) * EDGE.speed * passed;
    const [dx, dy] = [push(pointer.at.x, size.width), push(pointer.at.y - (camera.upright ? 0 : EDGE.size / 2), size.height)];
    if (!dx && !dy) return false;
    const next = moveBy(camera, layout, size, { dx, dy, zoom: 1, at: pointer.at });
    if (next.x === camera.x && next.y === camera.y) return false;
    [camera, isFull, comesBack] = [next, false, false];
    moveHand(pointer.at);
    return true;
  }

  const between = (a: Place, b: Place, share: number): Place => ({ t: a.t + (b.t - a.t) * share, e: a.e + (b.e - a.e) * share });

  function look(next: Camera, softly = true) {
    goal = softly && !stillness.matches ? next : null;
    if (!goal) camera = next;
    refresh();
  }

  function showAll() {
    isFull = true;
    comesBack = false;
    look(fullView(layout, size, camera.upright));
  }

  /** New places for all songs. The songs start where they are on the screen, and the song in the middle of the work stays where it is. */
  function arrange(isFirst = false) {
    if (!data) return;
    const upright = full.width < NARROW;
    layout = layoutRiver(content.map, roomIn(full, upright));
    wishTimes = content.songs.filter((s) => s.onRoute).map((s) => layout.places.get(s.id)!.t);
    const old = goal ?? camera;
    const onScreen = isFirst || old.upright !== upright ? null : new Map([...places].map(([id, p]) => [id, toScreen(camera, p)]));
    if (isFull || !onScreen) camera = fullView(layout, size, upright);
    else {
      const anchor = anchorSong(onScreen);
      const was = anchor && toScreen(old, places.get(anchor)!);
      const is = anchor && toScreen(old, layout.places.get(anchor)!);
      camera = was && is ? { ...old, x: old.x + was.x - is.x, y: old.y + was.y - is.y } : old;
    }
    goal = null;
    const to = new Map([...layout.places, ...newPlaces()]);
    if (onScreen && !stillness.matches) {
      const from = new Map([...onScreen].map(([id, at]) => [id, toRiver(camera, at)]));
      move = { from, to, start: performance.now() };
    } else {
      [move, places] = [null, to];
      water.draw(content, layout, places, upright);
    }
    // Until the next frame, each song of the content has a place.
    if (move) places = new Map([...to].map(([id, p]) => [id, move!.from.get(id) ?? p]));
    refresh();
  }

  /** The song that stays in its place on the screen: the one in focus, else the one in the middle of the view. */
  function anchorSong(onScreen: Map<TrackId, Point>): TrackId | null {
    const present = songIn(data!.focus);
    if (present && onScreen.has(present) && layout.places.has(present)) return present;
    const far = ({ x, y }: Point) => Math.hypot(x - size.width / 2, y - size.height / 2);
    return [...onScreen].filter(([id]) => layout.places.has(id)).sort((a, b) => far(a[1]) - far(b[1]))[0]?.[0] ?? null;
  }

  /** New songs are beside the song in focus: the chosen one, or all of them when the river is almost empty. */
  function newPlaces(): Map<TrackId, Place> {
    const present = songIn(data!.focus);
    const start = present && layout.places.get(present);
    if (!start) return new Map();
    const { focus } = data!;
    const fresh = ways.filter((w) => w.isNew && (content.songs.length < FEW_SONGS || (focus.is === 'way' && focus.to === w.song.id)));
    const bright = [...ways.filter((w) => !w.isNew).map((w) => w.song.id), ...content.lines.filter((l) => l.from === present || l.to === present).flatMap((l) => [l.from, l.to])];
    const found = placeNew(layout, camera.upright, start, fresh.map((w) => w.song.energy), [start, ...bright.map((id) => layout.places.get(id)!)]);
    return new Map(fresh.map((w, i) => [w.song.id, found[i]]));
  }

  function show(next: RiverData) {
    const last = data;
    data = next;
    const isNewContent = !last || next.set !== last.set || next.tracks !== last.tracks || next.graph !== last.graph || next.phases !== last.phases;
    if (isNewContent) content = contentOf(next);
    const present = songIn(next.focus);
    ways = waysFrom(present, next.ways, content, next);
    // The songs wait until the hand is free again. Only the lines change at once, so the route follows the energy line.
    const canStay = hand.is !== 'free' && content.songs.every((s) => places.has(s.id));
    if (isNewContent && !canStay) arrange(!last || !last.set.length);
    else if (isNewContent) water.draw(content, layout, places, camera.upright);
    else if (last.focus !== next.focus || last.ways !== next.ways) {
      const fresh = newPlaces();
      places = new Map([...(move?.to ?? places)].filter(([id]) => layout.places.has(id)));
      if (move) move.to = new Map([...places, ...fresh]);
      fresh.forEach((p, id) => places.set(id, p));
    }
    if (hand.is === 'free') hoverOff();
    if (last && present && JSON.stringify(last.focus) !== JSON.stringify(next.focus)) visit(next.focus);
    if (!present && comesBack) showAll();
    refresh();
  }

  function visit(focus: Focus) {
    const present = songIn(focus)!;
    const placeOf = (id: TrackId) => move?.to.get(id) ?? places.get(id);
    const start = placeOf(present);
    if (!start) return;
    let next = bringIn(goal ?? camera, size, start);
    const end = focus.is === 'way' && placeOf(focus.to);
    if (end) {
      const both = bringIn(next, size, end);
      const { x, y } = toScreen(both, start);
      if (x > 30 && y > 40 && x < size.width - 30 && y < size.height - 40) next = both;
    }
    const now = goal ?? camera;
    if (Math.hypot(next.x - now.x, next.y - now.y) < 1) return;
    comesBack ||= isFull;
    isFull = false;
    look(next);
  }

  /* What is under the pointer */

  function nearSongs(at: Point, not: ReadonlySet<TrackId>): { song: TrackId; distance: number }[] {
    const half = coverSize(camera) / 2;
    // The foot and the title belong to the song, too.
    const below = half + footHeight(2 * half) + TITLE;
    return [...places]
      .filter(([id]) => !not.has(id))
      .map(([song, place]) => {
        const p = toScreen(camera, place);
        return { song, distance: Math.hypot(Math.max(0, Math.abs(p.x - at.x) - half), Math.max(0, p.y - at.y - half, at.y - p.y - below)), middle: Math.hypot(p.x - at.x, p.y - at.y) };
      })
      .filter((n) => n.distance < 60)
      .sort((a, b) => a.distance - b.distance || a.middle - b.middle);
  }

  function songAt(at: Point, reach = 4): TrackId | null {
    const near = nearSongs(at, new Set()).filter((n) => n.distance <= reach);
    // New songs lie above the songs of the river.
    return (near.find((n) => !content.byId.has(n.song)) ?? near[0])?.song ?? null;
  }

  function lineAt(at: Point, kinds: 'route' | 'all') {
    const present = data && songIn(data.focus);
    let best = null;
    let nearest = Infinity;
    for (const line of content.lines) {
      const isRoute = line.step != null;
      if (kinds === 'route' ? !isRoute : present && line.from !== present && line.to !== present) continue;
      const distance = distanceTo(curveBetween(camera, places.get(line.from)!, places.get(line.to)!), at);
      if (distance > (isRoute ? ROUTE_REACH : LINK_REACH) || distance >= nearest) continue;
      [best, nearest] = [line, distance];
    }
    return best;
  }

  function wishPointAt(at: Point, reach: number): number {
    if (!data?.isShaping) return -1;
    const { wish } = data;
    return wish.findIndex((_, i) => {
      const p = toScreen(camera, wishPlace({ content, layout, wishTimes }, wish, i / (wish.length - 1)));
      return Math.hypot(p.x - at.x, p.y - at.y) < reach;
    });
  }

  /* The hand */

  function thingAt(at: Point, event: PointerEvent): Thing | null {
    const point = wishPointAt(at, event.pointerType === 'touch' ? 28 : 18);
    if (point >= 0) return { is: 'wish', point, line: data!.wish };
    const song = songAt(at);
    if (song) return content.byId.has(song) ? { is: 'song', song } : null;
    if (event.shiftKey) return { is: 'frame' };
    const step = lineAt(at, 'route')?.step;
    return step == null ? null : { is: 'route', step };
  }

  const moving = (song: TrackId) => (data!.chosen.size > 1 && data!.chosen.has(song) ? data!.chosen : new Set([song]));

  function moveHand(at: Point) {
    const place = toRiver(camera, at);
    const step = hand.is === 'route' ? hand.step : null;
    const ends = content.lines.filter((l) => step != null && l.step === step).flatMap((l) => [l.from, l.to]);
    const near = hand.is === 'song' || hand.is === 'route' ? nearSongs(at, new Set(ends)).filter((n) => content.byId.has(n.song)) : [];
    const landing = hand.is === 'song' ? landingAt(content, layout, place.t, moving(hand.song)) : null;
    const wish = Math.round(energyToWish(content, energyAt(layout.bands, place.e)) * 10) / 10;
    hand = nextHand(hand, { type: 'move', at, near, landing, wish });
    if (hand.is === 'song' && hand.far) match ??= matchesOf(hand.song);
    if (hand.is === 'wish') on.onWish(hand.line, false);
    showTag();
    refresh();
  }

  /** The songs that can come after this song are bright. */
  function matchesOf(song: TrackId): Map<TrackId, number> {
    const { tracks } = data!;
    return new Map(content.songs.map((s) => {
      const weak = s.id === song ? 0 : reasonsFor(tracks.get(song)!, tracks.get(s.id)!).filter((r) => r.grade === 'weak').length;
      return [s.id, weak === 0 ? 1 : weak === 1 ? 0.35 : 0.1];
    }));
  }

  function letGo() {
    const last = hand;
    hand = nextHand(hand, { type: 'let go' });
    [match, pointer] = [null, null];
    tag.hide();
    refresh();
    return last;
  }

  function drop() {
    const { chosen } = data!;
    const last = letGo();
    switch (last.is) {
      case 'song': {
        if (!last.far) return on.onChoose(toggled(chosen, last.song));
        if (last.on) return on.onLink(last.song, last.on);
        const songs = moving(last.song);
        const { landing } = last;
        const now = landingAt(content, layout, layout.places.get(last.song)!.t, songs);
        if (!landing || (songs.size === 1 && now.phase === landing.phase && now.to === landing.to)) return;
        return on.onMove(content.songs.filter((s) => songs.has(s.id)).map((s) => s.id), landing, ![...songs].some((id) => content.byId.get(id)?.onRoute));
      }
      case 'route': {
        const step = content.lines.find((l) => l.step === last.step);
        if (last.on && step) on.onMove([last.on], throughSong(step.from, last.on, step.to, last.step), false);
        return;
      }
      case 'wish':
        on.onWish(last.line, true);
        // The songs waited for the end of the drag.
        return arrange();
      case 'frame': {
        const [x0, x1] = [last.start.x, last.at.x].sort((a, b) => a - b);
        const [y0, y1] = [last.start.y, last.at.y].sort((a, b) => a - b);
        const inside = content.songs.map((s) => s.id).filter((id) => {
          const { x, y } = toScreen(camera, places.get(id)!);
          return x > x0 && x < x1 && y > y0 && y < y1;
        });
        return on.onChoose([...new Set([...chosen, ...inside])]);
      }
    }
  }

  /** The place on the route between two songs. The song keeps its phase when the phase fits between them. */
  function throughSong(from: TrackId, song: TrackId, to: TrackId, step: number): Landing {
    const phase = (id: TrackId) => content.phases.indexOf(content.byId.get(id)!.phase);
    const { order } = content.byId.get(song)!;
    return { phase: content.phases[Math.max(phase(from), Math.min(phase(to), phase(song)))], to: order != null && order <= step ? step : step + 1 };
  }

  const toggled = (chosen: ReadonlySet<TrackId>, song: TrackId) => (chosen.has(song) ? [...chosen].filter((id) => id !== song) : [...chosen, song]);

  /* The text beside the pointer */

  function showTag() {
    const text = pointer && tagText();
    if (text) tag.show(text, pointer!.at, size, pointer!.isFinger);
    else tag.hide();
  }

  function pair(from: TrackId, to: TrackId, more?: string[]): TagText | null {
    const [a, b] = [data!.tracks.get(from), data!.tracks.get(to)];
    const name = (id: TrackId) => nameOf(content.byId.get(id) ?? ways.find((w) => w.song.id === id)?.song);
    return a && b ? { title: `${name(from)} into ${name(to)}`, reasons: reasonsFor(a, b, data!.graph.link(from, to)), more } : null;
  }

  function tagText(): TagText | null {
    if (hand.is === 'song') {
      if (!hand.far) return null;
      if (hand.on) return pair(hand.song, hand.on, [data!.graph.link(hand.song, hand.on) ? 'These songs have a link already.' : 'Let go to link them.']);
      const { landing } = hand;
      if (!landing) return null;
      const songs = moving(hand.song);
      const last = content.songs.filter((s) => s.onRoute && !songs.has(s.id))[landing.to - 1];
      const where = last?.phase === landing.phase ? `after ${last.title}` : 'at the start';
      return { title: `${landing.phase.charAt(0).toUpperCase()}${landing.phase.slice(1)}, ${where}`, more: ['Go to a song to link them.'] };
    }
    if (hand.is === 'route') return { title: hand.on ? `The route goes through ${nameOf(content.byId.get(hand.on))}.` : 'Pull the route to a song.' };
    if (hand.is !== 'free') return null;
    const present = songIn(data?.focus ?? ALL);
    if (over) {
      if (present && present !== over) return pair(present, over, content.byId.has(over) && !data!.graph.link(present, over) ? ['The key L links them.'] : undefined);
      const track = data!.tracks.get(over);
      return track ? { title: track.title, more: [track.artist || 'Artist unknown', track.missing ? 'The file is not at its place.' : `${track.key ?? 'key unknown'}, ${bpmText(track)} BPM, ${track.energy == null ? 'energy unknown' : `energy ${track.energy}`}`] } : null;
    }
    const line = lineAt(pointer!.at, 'all');
    return line && pair(line.from, line.to, line.rating ? undefined : ['There is no link yet.']);
  }

  /* Listeners */

  const stopGestures = watchGestures(canvas, {
    onChange(change) {
      goal = null;
      isFull = comesBack = false;
      camera = moveBy(camera, layout, size, change);
      if (hand.is === 'free') hoverOff();
      else if (pointer) moveHand(pointer.at);
      refresh();
    },
    grab(at, event) {
      pointer = { at, isFinger: event.pointerType === 'touch', adds: event.shiftKey || event.metaKey };
      const thing = thingAt(at, event);
      if (!thing) return null;
      return {
        move(to) {
          pointer = { ...pointer!, at: to };
          if (hand.is === 'free') {
            hand = nextHand(hand, { type: 'take', thing, at });
            canvas.style.cursor = 'grabbing';
            // The finger feels that the song is in the hand.
            if (pointer.isFinger) navigator.vibrate?.(12);
          }
          moveHand(to);
        },
        drop(to) {
          canvas.style.cursor = '';
          // After Escape, the hand is empty already.
          if (hand.is === 'free') return;
          if (to) drop();
          else if (letGo().is === 'wish') arrange();
        },
      };
    },
    onTap(at) {
      // The text comes back when the pointer moves again.
      hoverOff();
      const adds = pointer?.adds ?? false;
      const song = songAt(at, 6);
      if (adds) return void (song && content.byId.has(song) && on.onChoose(toggled(data!.chosen, song)));
      if (song) return song === songIn(data!.focus) ? on.onOpen(song) : on.onFocus({ type: 'song', song });
      const line = lineAt(at, 'all');
      if (line) return on.onFocus({ type: 'way', from: line.from, to: line.to });
      if (data!.chosen.size) on.onChoose([]);
      on.onFocus({ type: 'all' });
    },
    onDoubleTap(at) {
      isFull = comesBack = false;
      look(moveBy(goal ?? camera, layout, size, { dx: 0, dy: 0, zoom: DOUBLE_TAP_ZOOM, at }));
    },
  });

  function hoverOff() {
    over = null;
    tag.hide();
  }
  const onHover = (event: PointerEvent) => {
    if (event.pointerType === 'touch' || event.buttons || hand.is !== 'free' || !data) return;
    const at = { x: event.offsetX, y: event.offsetY };
    pointer = { at, isFinger: false, adds: false };
    over = songAt(at);
    canvas.style.cursor = over || wishPointAt(at, 18) >= 0 ? 'grab' : lineAt(at, 'route') ? 'grab' : lineAt(at, 'all') ? 'pointer' : 'default';
    showTag();
  };
  const onLeave = () => {
    if (hand.is === 'free') hoverOff();
  };
  canvas.addEventListener('pointermove', onHover);
  canvas.addEventListener('pointerleave', onLeave);

  const observer = new ResizeObserver(() => {
    size = { width: canvas.clientWidth, height: canvas.clientHeight };
    if (!size.width || !size.height) return;
    const window = `${innerWidth} ${innerHeight}`;
    const isFirst = !full.window;
    const isLarger = size.width > full.width || size.height > full.height;
    if (full.window !== window || isLarger) {
      full = { width: full.window === window ? Math.max(full.width, size.width) : size.width, height: full.window === window ? Math.max(full.height, size.height) : size.height, window };
      arrange(isFirst);
    } else if (isFull && data?.focus.is === 'all') look(fullView(layout, size, camera.upright));
    // The canvas is empty after a change of its size, so it is drawn at once.
    cancelAnimationFrame(frame);
    draw(performance.now());
  });
  observer.observe(canvas);

  return {
    show,
    showAll,
    pointed: () => over,
    cancel() {
      const last = letGo();
      if (last.is === 'wish') arrange();
      return last.is !== 'free';
    },
    dispose() {
      cancelAnimationFrame(frame);
      // No later event, such as a cover that arrives, starts a new frame.
      frame = -1;
      stopGestures();
      observer.disconnect();
      canvas.removeEventListener('pointermove', onHover);
      canvas.removeEventListener('pointerleave', onLeave);
      pictures.dispose();
    },
  };
}
