import type { Change, Point } from '../../../gestures';
import { CELL, MOST_ZOOM, type Layout, type Place, type Room } from './layout';

/** Where the river is on the screen: its start and its lowest energy in pixels, and the zoom. */
export interface Camera extends Point {
  zoom: number;
  /** Time goes down and energy goes to the right. */
  upright: boolean;
}

export interface Size {
  width: number;
  height: number;
}

export const NEAREST = 3.2;
/** The names of the phases are above the river, and the numbers of the energy are beside it or below it. */
export const EDGE = { wide: { left: 34, top: 38, right: 10, bottom: 26 }, upright: { left: 8, top: 6, right: 8, bottom: 28 } };
const edge = ({ upright }: { upright: boolean }) => (upright ? EDGE.upright : EDGE.wide);

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export const toScreen = ({ x, y, zoom, upright }: Camera, { t, e }: Place): Point => (upright ? { x: x + e * zoom, y: y + t * zoom } : { x: x + t * zoom, y: y - e * zoom });
export const toRiver = ({ x, y, zoom, upright }: Camera, at: Point): Place => (upright ? { t: (at.y - y) / zoom, e: (at.x - x) / zoom } : { t: (at.x - x) / zoom, e: (y - at.y) / zoom });

/** The space that the river gets in a view of this size. */
export function roomIn({ width, height }: Size, upright: boolean): Room {
  const { left, top, right, bottom } = edge({ upright });
  const [across, down] = [Math.max(80, width - left - right), Math.max(80, height - top - bottom)];
  return upright ? { time: down, energy: across, upright } : { time: across, energy: down, upright };
}

/** The view that shows the full river. On a phone, it shows the full height of the energy, from the start of the evening. */
export function fullView({ length, height }: Layout, size: Size, upright: boolean): Camera {
  const { left, top } = edge({ upright });
  const room = roomIn(size, upright);
  const zoom = Math.min(room.energy / height, upright ? MOST_ZOOM : room.time / length, MOST_ZOOM);
  const spare = { time: Math.max(0, room.time - length * zoom) / 2, energy: (room.energy - height * zoom) / 2 };
  return upright ? { x: left + spare.energy, y: top, zoom, upright } : { x: left + spare.time, y: top + spare.energy + height * zoom, zoom, upright };
}

/** The river never leaves the screen fully, and it never gets too small. */
function limit(camera: Camera, layout: Layout, size: Size): Camera {
  const [a, b] = [toScreen(camera, { t: 0, e: 0 }), toScreen(camera, { t: layout.length, e: layout.height })];
  const keep = (from: number, to: number, room: number) => clamp(0, room * 0.4 - Math.max(from, to), room * 0.6 - Math.min(from, to));
  return { ...camera, x: camera.x + keep(a.x, b.x, size.width), y: camera.y + keep(a.y, b.y, size.height) };
}

export function moveBy(camera: Camera, layout: Layout, size: Size, { dx, dy, zoom, at }: Change): Camera {
  const least = Math.min(fullView(layout, size, camera.upright).zoom, (camera.upright ? size.height : size.width) / layout.length) * 0.8;
  const next = clamp(camera.zoom * zoom, least, NEAREST);
  const factor = next / camera.zoom;
  return limit({ ...camera, x: at.x + dx - (at.x - camera.x) * factor, y: at.y + dy - (at.y - camera.y) * factor, zoom: next }, layout, size);
}

/** In this distance from the edge, the view moves with the hand. In pixels, and in pixels for each millisecond. */
const PUSH = { size: 40, speed: 0.55 };

/** With something in the hand near the edge, the view goes on in this direction. A full wide view has all songs, so it stays. */
export function pushAtEdge(camera: Camera, layout: Layout, size: Size, at: Point, passed: number, isFull: boolean): Camera {
  if (isFull && !camera.upright) return camera;
  const push = (value: number, room: number) => (value < PUSH.size ? 1 : value > room - PUSH.size ? -1 : 0) * PUSH.speed * passed;
  const [dx, dy] = [push(at.x, size.width), push(at.y - (camera.upright ? 0 : PUSH.size / 2), size.height)];
  return dx || dy ? moveBy(camera, layout, size, { dx, dy, zoom: 1, at }) : camera;
}

/** The smallest move that brings this place into the view, with space for what comes after it. */
export function bringIn(camera: Camera, size: Size, place: Place): Camera {
  const { left, top, right, bottom } = edge(camera);
  const half = coverSize(camera) / 2;
  const after = CELL.wide.time * camera.zoom * 1.4;
  const { x, y } = toScreen(camera, place);
  const move = (value: number, low: number, high: number) => (low > high ? (low + high) / 2 - value : clamp(value, low, high) - value);
  return {
    ...camera,
    x: camera.x + move(x, left + half + 12, size.width - right - half - 12 - (camera.upright ? 0 : after)),
    y: camera.y + move(y, top + half + 28, size.height - bottom - half - 40 - (camera.upright ? after : 0)),
  };
}

/** One step of a soft move. `share` 1 is the goal. */
export const towards = (from: Camera, goal: Camera, share: number): Camera => ({
  ...goal,
  x: from.x + (goal.x - from.x) * share,
  y: from.y + (goal.y - from.y) * share,
  zoom: from.zoom + (goal.zoom - from.zoom) * share,
});

/** The side of a cover in pixels. It grows slower than the river, so there is more space between the songs in a near view. */
export function coverSize({ zoom, upright }: Camera): number {
  const cell = upright ? CELL.upright : CELL.wide;
  return clamp(53 * zoom ** 0.6, 8, Math.min(112, Math.min(cell.time, cell.energy) * zoom - 5));
}

/** The words below a cover: key and tempo in the foot, and then the title. */
export const FOOT = 17;
export const TITLE = 18;
/** From this size on, the foot of a cover has words. */
const WORDS = 41;
/** The height of the foot. Below a small cover, it is only a line with the colour of the key. */
export const footHeight = (side: number) => (side >= WORDS ? FOOT : Math.max(3, side * 0.1));

/** Eight numbers: the start, two control points and the end. */
export type Curve = [number, number, number, number, number, number, number, number];

/**
 * A line from the middle of a cover to the middle of a cover. The covers hide both ends.
 * It leaves in the direction of time and comes in in the direction of time, also when it goes back.
 */
export function curveBetween(camera: Camera, from: Place, to: Place): Curve {
  const [a, b] = [toScreen(camera, from), toScreen(camera, to)];
  const [along, across] = camera.upright ? [b.y - a.y, b.x - a.x] : [b.x - a.x, b.y - a.y];
  const least = Math.min(Math.abs(across) * 0.35, 46 * camera.zoom);
  const pull = along >= 0 ? Math.max(along * 0.5, least) : -Math.max(-along * 0.5, least);
  return camera.upright ? [a.x, a.y, a.x, a.y + pull, b.x, b.y - pull, b.x, b.y] : [a.x, a.y, a.x + pull, a.y, b.x - pull, b.y, b.x, b.y];
}

export function pointOn(c: Curve, u: number): Point {
  const v = 1 - u;
  const [p, q, r, s] = [v * v * v, 3 * v * v * u, 3 * v * u * u, u * u * u];
  return { x: p * c[0] + q * c[2] + r * c[4] + s * c[6], y: p * c[1] + q * c[3] + r * c[5] + s * c[7] };
}

const STEPS = 24;
export function distanceTo(c: Curve, at: Point): number {
  let best = Infinity;
  let last = pointOn(c, 0);
  for (let i = 1; i <= STEPS; i++) {
    const p = pointOn(c, i / STEPS);
    // The nearest point of the short straight part from `last` to `p`.
    const [dx, dy] = [p.x - last.x, p.y - last.y];
    const u = clamp(((at.x - last.x) * dx + (at.y - last.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    best = Math.min(best, Math.hypot(last.x + dx * u - at.x, last.y + dy * u - at.y));
    last = p;
  }
  return best;
}
