import { keyColour } from '../../../../core/key';
import { count } from '../../../../core/session';
import type { TrackId } from '../../../../core/types';
import { DIM, GROUND, INK } from '../../../draw/strip';
import type { Point } from '../../../gestures';
import { coverSize, curveBetween, pointOn, toRiver, toScreen, type Camera, type Curve, type Size } from './camera';
import type { Content, RiverLine, RiverSong, Way } from './content';
import type { Focus } from './focus';
import type { Hand } from './hand';
import { heightOf, type Layout, type Place } from './layout';
import { FOOT, TITLE, type Pictures } from './pictures';
import type { Water } from './water';

export interface Scene {
  content: Content;
  layout: Layout;
  /** Where the songs are now. During a move, they are between two layouts. New songs are in it too. */
  places: ReadonlyMap<TrackId, Place>;
  focus: Focus;
  ways: Way[];
  chosen: ReadonlySet<TrackId>;
  hand: Hand;
  /** While a song is in the hand: how well each song can come after it, 0 to 1. */
  match: ReadonlyMap<TrackId, number> | null;
  /** The energy line of the wish, and if the person can change it now. */
  wish: number[];
  isShaping: boolean;
}

const COLOUR = { quiet: '#8f9a9d', bad: '#ff8a75', wish: '#f2c14e', way: '#2b3a42', edge: '#413d34' };
const BODY = '"Sofia Sans Variable", sans-serif';
const NAME = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';
/** Fewer ways than this into a phase is a thin place. */
const FEW_WAYS = 3;
const LEAST_TITLE = 58;
/** From this size on, the foot has words. */
const WORDS = 41;

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const trace = (g: CanvasRenderingContext2D, c: Curve) => {
  g.moveTo(c[0], c[1]);
  g.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]);
};
const foot = (side: number) => (side >= WORDS ? FOOT : Math.max(3, side * 0.1));

/** The place of a point of the energy line. The points have equal distances on the route, so each phase gets a part of the line as long as the phase is. */
export const wishPlace = ({ bands, length }: Layout, wish: number[], part: number): Place => {
  const at = part * (wish.length - 1);
  const left = Math.min(wish.length - 2, Math.floor(at));
  return { t: part * length, e: heightOf(bands, wish[left] + (at - left) * (wish[left + 1] - wish[left])) };
};

/** Draws one frame. It keeps nothing between two frames. From back to front: water, steps of energy, links, route, songs, words, the hand, names. */
export function paint(canvas: HTMLCanvasElement, size: Size, camera: Camera, scene: Scene, water: Water, pictures: Pictures) {
  const density = devicePixelRatio || 1;
  const [wide, high] = [Math.round(size.width * density), Math.round(size.height * density)];
  if (canvas.width !== wide || canvas.height !== high) Object.assign(canvas, { width: wide, height: high });
  const g = canvas.getContext('2d', { alpha: false })!;
  g.setTransform(density, 0, 0, density, 0, 0);
  g.globalAlpha = 1;
  g.fillStyle = GROUND;
  g.fillRect(0, 0, size.width, size.height);
  g.lineJoin = 'round';

  const { content, layout, places, focus, hand, match, ways } = scene;
  const side = coverSize(camera);
  const half = side / 2;
  const below = foot(side);
  const screen = (id: TrackId) => toScreen(camera, places.get(id)!);
  const curve = (from: TrackId, to: TrackId) => curveBetween(camera, places.get(from)!, places.get(to)!);
  const present = focus.is === 'song' ? focus.song : focus.is === 'way' ? focus.from : null;
  const wayTo = focus.is === 'way' ? focus.to : null;
  const lit = brightSongs(content.lines, present, ways);
  const brightness = (id: TrackId) => (match ? 0.16 + 0.84 * (match.get(id) ?? 1) : hand.is === 'route' || !lit || lit.has(id) ? 1 : 0.2);

  g.globalAlpha = lit || match ? 0.6 : 1;
  water.paint(g, camera);
  g.globalAlpha = 1;
  drawSteps(g, size, camera, layout);
  if (!scene.isShaping && content.songs.length) drawWish(g, camera, layout, scene.wish, false);
  drawLinks();
  drawRoute();
  drawSongs();
  if (scene.isShaping || hand.is === 'wish') drawWish(g, camera, layout, hand.is === 'wish' ? hand.line : scene.wish, true);
  drawWays();
  drawHand();
  drawNames(g, size, camera, scene);

  /** Lines with the same look are one path, so 300 links are fast. */
  function drawLinks() {
    const looks = new Map<string, { path: Path2D; arrows: Path2D; colour: string; alpha: number; width: number }>();
    // Many lines are more quiet than a few lines, so the picture keeps its calm.
    const many = Math.max(0.42, Math.min(1, 7 / Math.sqrt(content.lines.length + 1)));
    for (const line of content.lines) {
      if (line.step != null && !lit && !match) continue;
      if (!line.rating) continue;
      const isLit = line.from === present || line.to === present;
      const strong = !match && isLit;
      const look = `${strong} ${!!line.weak} ${line.rating}`;
      let l = looks.get(look);
      if (!l) {
        const alpha = strong ? 1 : lit || match ? 0.13 : (line.weak ? 0.55 : 0.4 + line.rating * 0.13) * many;
        looks.set(look, (l = { path: new Path2D(), arrows: new Path2D(), alpha, colour: line.weak ? COLOUR.bad : strong ? INK : COLOUR.quiet, width: [0, 1.2, 2, 3.4][line.rating] * Math.max(0.75, Math.min(1.4, camera.zoom)) }));
      }
      const c = curve(line.from, line.to);
      l.path.moveTo(c[0], c[1]);
      l.path.bezierCurveTo(c[2], c[3], c[4], c[5], c[6], c[7]);
      arrow(l.arrows, c, half, 4);
    }
    g.lineCap = 'round';
    for (const { path, arrows, colour, alpha, width } of looks.values()) {
      Object.assign(g, { globalAlpha: alpha, strokeStyle: colour, fillStyle: colour, lineWidth: width });
      g.stroke(path);
      g.fill(arrows);
    }
    g.globalAlpha = 1;
  }

  function drawRoute() {
    const steps = content.lines.filter((l): l is RiverLine & { step: number } => l.step != null && !(hand.is === 'route' && hand.step === l.step));
    const curves = steps.map((l) => curve(l.from, l.to));
    g.globalAlpha = lit || match ? 0.24 : 1;
    g.lineCap = 'round';
    routeLine(g, curves, steps, half);
    // A weak match on the route has a mark in its middle.
    g.fillStyle = COLOUR.bad;
    g.strokeStyle = GROUND;
    g.lineWidth = 2.5;
    steps.forEach((step, i) => {
      if (!step.weak) return;
      const { x, y } = pointOn(curves[i], 0.5);
      g.beginPath();
      g.moveTo(x, y - 7);
      g.lineTo(x + 7, y);
      g.lineTo(x, y + 7);
      g.lineTo(x - 7, y);
      g.closePath();
      g.stroke();
      g.fill();
    });
    g.globalAlpha = 1;
  }

  function drawSongs() {
    const inView = content.songs.filter((s) => {
      const p = screen(s.id);
      return p.x > -side && p.y > -side && p.x < size.width + side && p.y < size.height + side;
    });
    const bright = inView.filter((s) => brightness(s.id) > 0.4 && !(hand.is === 'song' && hand.far && hand.song === s.id));
    for (const song of inView) {
      const { x, y } = screen(song.id);
      const held = hand.is === 'song' && hand.far && hand.song === song.id;
      g.globalAlpha = held ? 0.4 : brightness(song.id);
      drawSong(song, x, y);
      if (song.isDeadEnd) deadEnd(x, y);
      if (scene.chosen.has(song.id)) frame(x, y, DIM, 2);
    }
    g.globalAlpha = 1;
    if (present && places.has(present)) {
      const { x, y } = screen(present);
      frame(x, y, INK, 3);
    }
    for (const { song, width } of titleSpaces(bright, screen, half, below)) pictures.title(g, song, screen(song.id).x, screen(song.id).y + half + below + 1, width);
    for (const song of inView) {
      if (song.order == null || (present && ways.some((w) => w.song === song))) continue;
      const { x, y } = screen(song.id);
      g.globalAlpha = Math.max(0.3, brightness(song.id));
      badge(String(song.order), x - half, y - half);
    }
    g.globalAlpha = 1;
    if (present) for (const line of content.lines) if (line.weak && line.rating && (line.from === present || line.to === present)) note(line.weak, pointOn(curve(line.from, line.to), 0.5));
  }

  function drawSong(song: RiverSong, x: number, y: number) {
    const [left, top] = [x - half, y - half];
    const alpha = g.globalAlpha;
    if (song.missing) g.globalAlpha = alpha * 0.45;
    g.drawImage(pictures.cover(song), left, top, side, side);
    g.globalAlpha = alpha;
    g.fillStyle = song.missing ? COLOUR.bad : keyColour(song.key);
    g.beginPath();
    g.roundRect(left, top + side - 0.5, side, below + 0.5, [0, 0, Math.min(5, below), Math.min(5, below)]);
    g.fill();
    const words = side >= WORDS ? pictures.foot(song, side) : null;
    if (words) g.drawImage(words.bitmap, Math.round((x - words.width / 2) * density) / density, Math.round((top + side) * density) / density, words.bitmap.width / density, words.bitmap.height / density);
  }

  /** The songs that can come next: a dotted line where there is no link yet, and the key of each one. */
  function drawWays() {
    if (!present || !places.has(present)) return;
    const linked = new Set(content.lines.filter((l) => l.from === present && l.rating).map((l) => l.to));
    g.lineCap = 'round';
    for (const { song, weak } of ways) {
      if (!places.has(song.id)) continue;
      if (linked.has(song.id) && song.id !== wayTo) continue;
      const isChosen = song.id === wayTo;
      Object.assign(g, { strokeStyle: weak ? COLOUR.bad : INK, lineWidth: isChosen ? 3.5 : 1.8, globalAlpha: isChosen ? 1 : 0.6 });
      g.setLineDash(linked.has(song.id) ? [] : [1, isChosen ? 7 : 5.5]);
      g.beginPath();
      trace(g, curve(present, song.id));
      g.stroke();
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
    const fresh = ways.filter((w) => w.isNew && places.has(w.song.id));
    for (const { song } of fresh) drawSong(song, screen(song.id).x, screen(song.id).y);
    // The lines go under these two covers, too.
    const { x, y } = screen(present);
    drawSong(content.byId.get(present) ?? fresh[0].song, x, y);
    frame(x, y, INK, 3);
    for (const { song, width } of titleSpaces(fresh.map((w) => w.song), screen, half, below)) pictures.title(g, song, screen(song.id).x, screen(song.id).y + half + below + 1, width);
    ways.forEach(({ song, isNew }, i) => {
      if (!places.has(song.id)) return;
      const p = screen(song.id);
      if (!isNew) drawSong(song, p.x, p.y);
      if (song.id === wayTo) frame(p.x, p.y, INK, 2);
      if (i < 9) keyCap(String(i + 1), p.x - half, p.y - half);
    });
  }

  function drawHand() {
    if (hand.is === 'song' && hand.far) {
      const song = content.byId.get(hand.song);
      if (!song) return;
      if (hand.on) {
        const target = screen(hand.on);
        const isGood = (match?.get(hand.on) ?? 1) > 0.5;
        const c = curve(hand.song, hand.on);
        Object.assign(g, { strokeStyle: isGood ? INK : COLOUR.bad, fillStyle: isGood ? INK : COLOUR.bad, lineWidth: 5, lineCap: 'round' });
        g.beginPath();
        trace(g, c);
        g.stroke();
        const p = screen(hand.song);
        drawSong(song, p.x, p.y);
        frame(p.x, p.y, INK, 2);
        const on = content.byId.get(hand.on);
        if (on) drawSong(on, target.x, target.y);
        frame(target.x, target.y, isGood ? INK : COLOUR.bad, 5);
        return;
      }
      drawLanding(song, toRiver(camera, hand.at).t);
      g.globalAlpha = 0.92;
      drawSong(song, hand.at.x, hand.at.y);
      g.globalAlpha = 1;
      return;
    }
    if (hand.is === 'route') {
      const step = content.lines.find((l) => l.step === hand.step);
      if (!step) return;
      const middle = hand.on ? places.get(hand.on)! : toRiver(camera, hand.at);
      const curves = [curveBetween(camera, places.get(step.from)!, middle), curveBetween(camera, middle, places.get(step.to)!)];
      g.lineCap = 'round';
      routeLine(g, curves, [step, step].map(() => ({ rating: 2 })), half);
      for (const id of [step.from, step.to, ...(hand.on ? [hand.on] : [])]) {
        const song = content.byId.get(id)!;
        const p = screen(id);
        drawSong(song, p.x, p.y);
        if (id === hand.on) frame(p.x, p.y, INK, 4);
      }
      if (!hand.on) dot(hand.at);
    }
    if (hand.is === 'frame') {
      Object.assign(g, { strokeStyle: INK, lineWidth: 1.5, fillStyle: '#f4efe312' });
      g.setLineDash([4, 5]);
      g.beginPath();
      g.rect(hand.start.x, hand.start.y, hand.at.x - hand.start.x, hand.at.y - hand.start.y);
      g.fill();
      g.stroke();
      g.setLineDash([]);
    }
  }

  /** The place in time where the song will be. Its height stays, because the energy of a song does not change. */
  function drawLanding(song: RiverSong, t: number) {
    const { x, y } = toScreen(camera, { t, e: places.get(song.id)!.e });
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.setLineDash([2, 6]);
    g.lineCap = 'round';
    g.beginPath();
    if (camera.upright) {
      g.moveTo(0, y);
      g.lineTo(size.width, y);
    } else {
      g.moveTo(x, 36);
      g.lineTo(x, size.height);
    }
    g.stroke();
    g.setLineDash([3, 5]);
    g.beginPath();
    g.roundRect(x - half, y - half, side, side + below, 5);
    g.fillStyle = '#171613aa';
    g.fill();
    g.stroke();
    g.setLineDash([]);
  }

  function dot(at: Point) {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(at.x, at.y, 7, 0, 7);
    g.fill();
  }

  function frame(x: number, y: number, colour: string, width: number) {
    g.strokeStyle = colour;
    g.lineWidth = width;
    const space = width / 2 + 0.5;
    g.beginPath();
    g.roundRect(x - half - space, y - half - space, side + 2 * space, side + below + 2 * space, 4);
    g.stroke();
  }

  /** A wall behind the song. */
  function deadEnd(x: number, y: number) {
    g.fillStyle = COLOUR.bad;
    const thick = Math.max(3, Math.min(5, side * 0.09));
    if (camera.upright) g.fillRect(x - half * 0.8, y + half + below + 4, side * 0.8, thick);
    else g.fillRect(x + half + 5, y - half * 0.85, thick, side * 0.85 + below);
  }

  function badge(text: string, x: number, y: number) {
    const small = side < 34;
    g.font = `800 ${small ? 14 : 17}px ${NAME}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const height = small ? 16 : 20;
    const width = Math.max(height, g.measureText(text).width + (small ? 7 : 9));
    const left = x - (small ? 5 : 7);
    const top = y - (small ? 7 : 8);
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(left, top, width, height, height / 2);
    g.fill();
    g.fillStyle = GROUND;
    g.fillText(text, left + width / 2, top + height / 2 + 1);
  }

  function keyCap(text: string, x: number, y: number) {
    g.beginPath();
    g.roundRect(x - 10, y - 10, 22, 22, 5);
    g.fillStyle = GROUND;
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = INK;
    g.font = `700 14px ${BODY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x + 1, y + 1.5);
  }

  /** Why a match is weak, on its line. */
  function note(text: string, { x, y }: Point) {
    g.font = `600 14px ${BODY}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    halo(g, text, x, y, COLOUR.bad);
  }
}

/** The songs that stay bright: the song in focus, all songs with a link to it or from it, and the ways out. */
function brightSongs(lines: RiverLine[], present: TrackId | null, ways: Way[]): Set<TrackId> | null {
  if (!present) return null;
  const mine = lines.filter((l) => l.rating && (l.from === present || l.to === present));
  return new Set([present, ...mine.flatMap((l) => [l.from, l.to]), ...ways.map((w) => w.song.id)]);
}

/** The width that each title can have. Two neighbours share the space between them, and a title without space does not show. */
function titleSpaces(songs: RiverSong[], screen: (id: TrackId) => Point, half: number, below: number): { song: RiverSong; width: number }[] {
  const all = songs.map((song) => ({ song, ...screen(song.id) }));
  return all.flatMap((a) => {
    let free = 110;
    const top = a.y + half + below;
    for (const b of all) {
      if (b === a) continue;
      const dx = Math.abs(a.x - b.x);
      if (dx > 2 * free + half) continue;
      if (b.y - half < top + TITLE && b.y + half + below > top) free = Math.min(free, dx - half - 4);
      if (Math.abs(a.y - b.y) < TITLE) free = Math.min(free, dx / 2 - 3);
    }
    return free * 2 >= LEAST_TITLE ? [{ song: a.song, width: free * 2 }] : [];
  });
}

/** Only a line that goes back in time gets an arrow. All other lines go on in time. */
function arrow(to: CanvasPath, c: Curve, half: number, size: number) {
  const back = c[2] === c[0] ? c[3] < c[1] : c[2] < c[0];
  if (!back) return;
  const [x, y] = [c[6], c[7]];
  if (c[2] === c[0]) {
    to.moveTo(x, y + half);
    to.lineTo(x - size, y + half + size * 1.7);
    to.lineTo(x + size, y + half + size * 1.7);
  } else {
    to.moveTo(x + half, y);
    to.lineTo(x + half + size * 1.7, y - size);
    to.lineTo(x + half + size * 1.7, y + size);
  }
  to.closePath();
}

/** The route: one strong line. It is dashed where there is no link yet. */
function routeLine(g: CanvasRenderingContext2D, curves: Curve[], steps: Pick<RiverLine, 'rating'>[], half: number) {
  for (const [isGround, width] of [[true, 9.5], [false, 4.5]] as const) {
    curves.forEach((c, i) => {
      g.strokeStyle = g.fillStyle = isGround ? GROUND : INK;
      g.lineWidth = width;
      g.setLineDash(!isGround && !steps[i].rating ? [4, 9] : []);
      g.beginPath();
      trace(g, c);
      g.stroke();
      g.setLineDash([]);
      g.beginPath();
      arrow(g, c, half, isGround ? 9 : 7);
      g.fill();
    });
  }
}

function drawSteps(g: CanvasRenderingContext2D, size: Size, camera: Camera, { areas, bands }: Layout) {
  const line = (at: Point) => {
    g.moveTo(camera.upright ? at.x : 0, camera.upright ? 0 : at.y);
    g.lineTo(camera.upright ? at.x : size.width, camera.upright ? size.height : at.y);
  };
  g.lineCap = 'butt';
  g.lineWidth = 1;
  g.strokeStyle = '#ffffff10';
  g.beginPath();
  for (const band of bands.slice(1)) line(toScreen(camera, { t: 0, e: band.from }));
  g.stroke();
  g.strokeStyle = '#ffffff30';
  g.lineCap = 'round';
  g.lineWidth = 2;
  g.setLineDash([1, 6]);
  g.beginPath();
  for (const area of areas.slice(1)) {
    const at = toScreen(camera, { t: area.from, e: 0 });
    g.moveTo(camera.upright ? 0 : at.x, camera.upright ? at.y : 0);
    g.lineTo(camera.upright ? size.width : at.x, camera.upright ? at.y : size.height);
  }
  g.stroke();
  g.setLineDash([]);
}

function drawWish(g: CanvasRenderingContext2D, camera: Camera, layout: Layout, wish: number[], isShaping: boolean) {
  const line = () => {
    g.beginPath();
    for (let i = 0; i <= 80; i++) {
      const p = toScreen(camera, wishPlace(layout, wish, i / 80));
      if (i) g.lineTo(p.x, p.y);
      else g.moveTo(p.x, p.y);
    }
    g.stroke();
  };
  if (isShaping) {
    Object.assign(g, { strokeStyle: GROUND, lineWidth: 7 });
    line();
  }
  g.setLineDash(isShaping ? [] : [6, 7]);
  Object.assign(g, { strokeStyle: isShaping ? COLOUR.wish : '#f2c14e55', lineWidth: isShaping ? 2.5 : 1.5 });
  line();
  g.setLineDash([]);
  if (!isShaping) return;
  wish.forEach((_, i) => {
    const p = toScreen(camera, wishPlace(layout, wish, i / (wish.length - 1)));
    g.beginPath();
    g.arc(p.x, p.y, 10, 0, 7);
    g.fillStyle = GROUND;
    g.fill();
    g.lineWidth = 4;
    g.stroke();
  });
}

function halo(g: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string) {
  g.lineWidth = 5;
  g.lineJoin = 'round';
  g.strokeStyle = GROUND;
  g.strokeText(text, x, y);
  g.fillStyle = colour;
  g.fillText(text, x, y);
}

/** The names of the phases and the numbers of the energy stay at the edge of the view, above all songs. */
function drawNames(g: CanvasRenderingContext2D, size: Size, camera: Camera, { content, layout, hand }: Scene) {
  const landing = hand.is === 'song' ? hand.landing?.phase : null;
  /** Where the part of the phase starts and ends that is in the view. */
  const span = (i: number) => {
    const axis = camera.upright ? 'y' : 'x';
    return [toScreen(camera, { t: layout.areas[i].from, e: 0 })[axis], toScreen(camera, { t: layout.areas[i].to, e: 0 })[axis]];
  };
  const nameFont = `800 22px ${NAME}`;
  g.textBaseline = 'middle';

  if (camera.upright) {
    layout.areas.forEach((area, i) => {
      const [from, to] = span(i);
      if (to < 0 || from > size.height) return;
      const y = Math.min(Math.max(from, 0) + 16, to - 14);
      g.font = nameFont;
      g.textAlign = 'left';
      halo(g, capital(area.phase), 12, y, landing && landing !== area.phase ? DIM : INK);
      const width = g.measureText(capital(area.phase)).width;
      g.font = `400 14px ${BODY}`;
      halo(g, area.songs ? count(area.songs, 'song') : 'empty', 20 + width, y + 1, DIM);
      if (i && from > 0 && hasSongsOnBothSides(layout, i)) waysChip(g, content.waysInto[i], size.width - 12, from, 'right');
    });
    g.fillStyle = GROUND;
    g.fillRect(0, size.height - 24, size.width, 24);
    g.font = `600 14px ${BODY}`;
    g.textAlign = 'left';
    g.fillStyle = DIM;
    g.fillText('Energy', 10, size.height - 11);
    g.textAlign = 'center';
    for (const band of layout.bands) {
      const { x } = toScreen(camera, { t: 0, e: (band.from + band.to) / 2 });
      if (x > 70 && x < size.width - 8) g.fillText(String(band.energy), x, size.height - 11);
    }
    return;
  }

  g.fillStyle = GROUND;
  g.fillRect(0, 0, size.width, 34);
  g.fillStyle = COLOUR.edge;
  g.fillRect(0, 33, size.width, 1);
  // A chip with the ways stands on the border of two phases. The name of the phase starts after it.
  const chips = layout.areas.map((_, i) => {
    const [from] = span(i);
    return i && hasSongsOnBothSides(layout, i) && from > 0 && from < size.width ? waysChip(g, content.waysInto[i], from, 17, 'center') : null;
  });
  layout.areas.forEach((area, i) => {
    const [from, to] = span(i);
    if (to < 0 || from > size.width) return;
    const start = chips[i]?.right ?? Math.max(from, 0);
    const end = Math.min(chips[i + 1]?.left ?? to, size.width);
    const name = capital(area.phase);
    const songs = area.songs ? count(area.songs, 'song') : 'empty';
    g.font = nameFont;
    const nameWidth = g.measureText(name).width;
    g.font = `400 14px ${BODY}`;
    const songsWidth = g.measureText(songs).width;
    const isFull = end - start >= nameWidth + songsWidth + 28;
    // In a wide phase, the name is at the start. In a narrow phase, it is in the middle of its space.
    const x = Math.max(start + 8, Math.min(start + 14, end - nameWidth - (isFull ? songsWidth + 8 : 0) - 8));
    g.save();
    g.beginPath();
    g.rect(start, 0, Math.max(0, end - start), 33);
    g.clip();
    if (landing === area.phase) {
      g.fillStyle = COLOUR.way;
      g.fillRect(from, 0, to - from, 33);
    }
    g.textAlign = 'left';
    g.font = nameFont;
    g.fillStyle = area.songs || landing === area.phase ? INK : DIM;
    g.fillText(name, x, 18);
    g.font = `400 14px ${BODY}`;
    g.fillStyle = DIM;
    if (isFull) g.fillText(songs, x + nameWidth + 8, 19);
    g.restore();
  });
  // On top of the shade of the phase.
  layout.areas.forEach((_, i) => chips[i] && waysChip(g, content.waysInto[i], span(i)[0], 17, 'center'));

  g.font = `600 14px ${BODY}`;
  g.textAlign = 'left';
  halo(g, 'Energy', 8, 48, DIM);
  for (const band of layout.bands) {
    const { y } = toScreen(camera, { t: 0, e: (band.from + band.to) / 2 });
    if (y > 64 && y < size.height - 8) halo(g, String(band.energy), 10, y, DIM);
  }
}

const hasSongsOnBothSides = ({ areas }: Layout, i: number) => areas[i].songs > 0 && areas.slice(0, i).some((a) => a.songs > 0);

/** The number of ways into a phase. A thin place has the warning colour. */
function waysChip(g: CanvasRenderingContext2D, ways: number, x: number, y: number, align: 'center' | 'right'): { left: number; right: number } {
  g.font = `700 14px ${BODY}`;
  const text = count(ways, 'way');
  const width = g.measureText(text).width + 14;
  const left = align === 'right' ? x - width : x - width / 2;
  g.beginPath();
  g.roundRect(left, y - 10, width, 20, 10);
  g.fillStyle = ways < FEW_WAYS ? COLOUR.bad : COLOUR.way;
  g.fill();
  g.fillStyle = ways < FEW_WAYS ? GROUND : INK;
  g.textAlign = 'center';
  g.fillText(text, left + width / 2, y + 1);
  return { left: left - 4, right: left + width + 4 };
}
