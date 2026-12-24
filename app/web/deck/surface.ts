import { barAt, barLength, barTime, clock, sectionAt } from '../../core/bars';
import { withEdit } from '../../core/edits';
import type { Track } from '../../core/types';
import { watchGestures, type Point } from '../gestures';
import { player } from '../player';
import { createWave, type Picture, type Spot, type Touch } from '../wave';
import { next as nextCamera, spanOf, type Camera, type CameraEvent } from './camera';
import { correctedBy } from './changes';
import { drop, sourcesOf } from './edit';
import { editing, openOf, type Editing, type Held } from './editing';
import { LABEL_NAMES } from '../wave/look';
import { m } from '../words';

/** The picture of the track in the deck, and all that a hand does with it. React only gives it the data. */
export interface Surface {
  show(picture: Picture & { source: Track }): void;
  /** The playhead is at this second now. */
  goTo(seconds: number, plays: boolean): void;
  /** The picture goes back to the playhead. */
  back(): void;
  dispose(): void;
}

interface Parts {
  /** Gets the gestures, and tells a screen reader where the playhead is. */
  box: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Shows only while the playhead is not in the picture. */
  back: HTMLElement;
}

/** Bars in view, one number for each kind of work. It stays the same for the next track. For the beat grid, 10 ms must show. */
type Work = 'song' | 'grid';
const bars: Record<Work, number> = { song: 0, grid: 2 };
const BARS = 16;
/** Pixels for each bar on a small screen. */
const SMALL_BAR = 45;
const DOUBLE_TAP_ZOOM = 2;
/** The distance to a border that still counts, in pixels. */
const REACH = { mouse: 7, pen: 12, touch: 22 } as const;
const STILL = { dx: 0, dy: 0, zoom: 1, at: { x: 0, y: 0 } };
const stillness = matchMedia('(prefers-reduced-motion: reduce)');

const workOf = (state: Editing): Work => (openOf(state).is === 'grid' ? 'grid' : 'song');

export function createSurface({ box, canvas, back }: Parts): Surface {
  const wave = createWave(canvas);
  let picture: (Picture & { source: Track }) | null = null;
  let camera: Camera = { length: 0, playhead: 0, plays: false, look: { is: 'follows', slide: 0 } };
  let work = workOf(editing.now());
  /** The mouse rests here. */
  let mouse: Point | null = null;
  let frameAt = 0;
  let toldBar = -1;

  const change = (event: CameraEvent) => (camera = nextCamera(camera, event));
  /** The seconds in view, never far outside of the track. */
  const span = () => wave.move(spanOf(camera), STILL);
  const zoomTo = (count: number) => (camera = { ...camera, length: Math.min(picture!.track.duration, count * barLength(picture!.track.grid)) });

  function touch(): Touch | null {
    const state = editing.now();
    if (state.is === 'border') return { on: 'border', section: state.section, held: true };
    const open = openOf(state);
    if (open.is === 'grid') return { on: 'grid' };
    if (open.is === 'section') return { on: 'section', section: open.section };
    if (!mouse || 'then' in state) return null;
    const spot = wave.at(mouse, REACH.mouse);
    if (spot.border != null) return { on: 'border', section: spot.border };
    return spot.part === 'detail' && !spot.name ? { on: 'place', seconds: spot.seconds } : null;
  }

  function paint() {
    if (!picture || !canvas.clientWidth) return;
    const [from, to] = span();
    wave.look({ from, to, playhead: camera.playhead, touch: touch() });
    const side = camera.playhead < from ? 'left' : camera.playhead > to ? 'right' : '';
    if (back.dataset.side !== side) back.dataset.side = side;
  }
  /** While the track plays, the next frame paints anyway. */
  const paintSoon = () => camera.plays || paint();

  /** Tell a screen reader the place, one time for each bar. */
  function tell({ grid, bars: all, sections }: Track, seconds: number) {
    const bar = Math.max(0, Math.min(all, Math.floor(barAt(grid, seconds) + 1e-6)));
    if (bar === toldBar) return;
    toldBar = bar;
    box.setAttribute('aria-valuenow', String(bar));
    const label = sectionAt(sections, bar)?.label;
    box.setAttribute('aria-valuetext', m.deck_playhead_text({ time: clock(seconds), bar: bar + 1, section: label ? LABEL_NAMES[label]() : '' }));
  }

  /* What the person holds */

  /** The track as it is when the person drops what they hold. */
  function draft(held: Held): Track {
    const { track, source } = picture!;
    const { edit, order } = correctedBy(held, sourcesOf(track));
    return withEdit(source, edit ?? undefined, order);
  }

  /** The key E opens the section at the playhead, also when the person looks at a different place. */
  function isInView(section: number): boolean {
    const { grid, sections } = picture!.track;
    const [from, to] = span();
    const { start, end } = sections[section] ?? { start: 0, end: 0 };
    return barTime(grid, start) < to && barTime(grid, end) > from;
  }

  const stopWatching = editing.subscribe(() => {
    const state = editing.now();
    if (!picture) return;
    if (work !== workOf(state)) {
      work = workOf(state);
      zoomTo(bars[work]);
      change({ type: 'back' });
    }
    const open = openOf(state);
    if (open.is === 'section' && !isInView(open.section)) change({ type: 'back' });
    if (state.is === 'border' || state.is === 'beats') {
      const track = draft(state);
      wave.show({ ...picture, track });
      if (state.then.is === 'grid' && state.then.clicks === 'shown') player.setClicks(track.grid);
    } else wave.show(picture);
    paint();
  });

  const clampedBar = ({ sections, grid }: Track, section: number, seconds: number) =>
    Math.max(sections[section - 1].start + 1, Math.min(sections[section].end - 1, Math.round(barAt(grid, seconds))));

  /** What is held now, for a hand at this point. `start` is the place where the drag began. */
  function heldAt(start: Spot, at: Point): Held {
    const { track } = picture!;
    const { seconds } = wave.at(at);
    if (start.part === 'overview') return { is: 'playhead', at: barOf(track, seconds) };
    if (work === 'grid') return { is: 'beats', seconds: seconds - start.seconds };
    return { is: 'border', section: start.border!, bar: clampedBar(track, start.border!, seconds) };
  }

  /** The sound starts here after a drop. A start of a section comes one bar later, so that the person hears how the song goes into it. */
  function hear(held: Held) {
    const { track } = picture!;
    if (held.is === 'playhead') player.play(track, held.at);
    if (held.is === 'border') player.play(track, Math.max(0, barTime(track.grid, held.bar - 1)));
  }

  /** The drag ends without a change. The clicks go back to the beats that the person sees again. */
  function letGo() {
    isDragged = false;
    change({ type: 'letGo' });
    editing.send({ type: 'cancel' });
    const open = openOf(editing.now());
    if (open.is === 'grid' && open.clicks === 'shown') player.setClicks(picture!.track.grid);
  }

  /** The pointer holds something. The keys move the beats too, and they save their work themselves. */
  let isDragged = false;

  function grab(point: Point, event: PointerEvent) {
    const spot = wave.at(point, REACH[event.pointerType as keyof typeof REACH] ?? REACH.mouse);
    if (spot.part === 'detail' && work === 'song' && spot.border == null) return null;
    const { id } = picture!.track;
    return {
      atOnce: spot.part === 'overview',
      move(at: Point) {
        if (picture!.track.id !== id) return;
        isDragged = true;
        if (!('then' in editing.now())) {
          mouse = null;
          if (spot.part === 'detail') change({ type: 'hold' });
        }
        editing.send({ type: 'hold', what: heldAt(spot, at) });
      },
      drop(at: Point | null) {
        if (!at || picture!.track.id !== id) return letGo();
        const held = heldAt(spot, at);
        isDragged = false;
        if (held.is === 'playhead' || drop(picture!.track, held)) hear(held);
        change({ type: 'letGo' });
        editing.send({ type: 'drop' });
      },
    };
  }

  function tap(at: Point) {
    const { track } = picture!;
    const { part, name, seconds, section, cue } = wave.at(at);
    if (cue != null) return player.play(track, cue);
    const start = section == null ? 0 : barTime(track.grid, track.sections[section].start);
    if (part === 'overview') return player.play(track, Math.max(0, name ? start : barOf(track, seconds)));
    if (!name) return player.play(track, seconds);
    const open = openOf(editing.now());
    if (section == null || (open.is === 'section' && open.section === section)) editing.close();
    else editing.open({ is: 'section', section, of: track.id });
  }

  const stopGestures = watchGestures(box, {
    mayDrag: (event) => !(event.target as Element).closest('button, label'),
    grab,
    onTap: tap,
    onDoubleTap: (at) => wave.at(at).part === 'detail' && zoom(DOUBLE_TAP_ZOOM, at),
    onChange({ dx, zoom: factor, at }) {
      if (factor !== 1) zoom(factor, at);
      if (dx) change({ type: 'moved', span: wave.move(span(), { dx, dy: 0, zoom: 1, at }) });
      paintSoon();
    },
  });

  function zoom(factor: number, at: Point) {
    const [from, to] = wave.move(span(), { dx: 0, dy: 0, zoom: factor, at });
    bars[work] = (to - from) / barLength(picture!.track.grid);
    if (camera.plays && camera.look.is === 'follows') change({ type: 'zoomed', length: to - from });
    else change({ type: 'moved', span: [from, to] });
    paintSoon();
  }

  /* The mouse shows what a press would take */

  const onHover = (event: PointerEvent) => {
    mouse = event.pointerType === 'mouse' && !event.buttons && !(event.target as Element).closest('button, label') ? { x: event.clientX - box.getBoundingClientRect().left, y: event.clientY - box.getBoundingClientRect().top } : null;
    if (event.buttons || !picture) return;
    const spot = mouse && wave.at(mouse, REACH.mouse);
    const cursor = !spot ? '' : work === 'grid' && spot.part === 'detail' ? 'grab' : spot.border != null ? 'ew-resize' : 'pointer';
    if (box.style.cursor !== cursor) box.style.cursor = cursor;
    paintSoon();
  };
  const onLeave = () => {
    mouse = null;
    paintSoon();
  };
  /** Press or Tab key: only the second one needs a frame to show the focus. */
  const onPress = () => void (box.dataset.pressed = 'true');
  const onBlur = () => void (box.dataset.pressed = 'false');
  const listeners = [['pointermove', onHover], ['pointerleave', onLeave], ['pointerdown', onPress], ['blur', onBlur]] as [string, EventListener][];
  listeners.forEach(([type, f]) => box.addEventListener(type, f));
  const observer = new ResizeObserver(paint);
  observer.observe(canvas);

  return {
    show(next) {
      const isNew = next.track.id !== picture?.track.id;
      picture = next;
      if (isNew && isDragged) letGo();
      wave.show(next);
      if (isNew) {
        bars.song ||= Math.min(BARS, canvas.clientWidth / SMALL_BAR);
        camera = { ...camera, look: { is: 'follows', slide: 0 } };
        zoomTo(bars[work]);
        toldBar = -1;
      }
      paint();
    },
    goTo(seconds, plays) {
      const now = performance.now();
      const passed = stillness.matches ? Infinity : Math.min(50, now - frameAt) / 1000;
      frameAt = now;
      change({ type: 'playhead', at: seconds, plays, passed });
      if (picture) tell(picture.track, seconds);
      paint();
    },
    back() {
      change({ type: 'back' });
      paintSoon();
    },
    dispose() {
      stopWatching();
      stopGestures();
      observer.disconnect();
      listeners.forEach(([type, f]) => box.removeEventListener(type, f));
      wave.dispose();
    },
  };
}

/** The start of the bar at this second, inside the file. */
const barOf = ({ grid }: Track, seconds: number) => Math.max(0, barTime(grid, Math.floor(barAt(grid, seconds) + 1e-6)));
