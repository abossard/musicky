export interface Point {
  x: number;
  y: number;
}

/** The part of the sound map that is in view. `x` and `y` are the map position in the middle. Zoom 1 shows the full map. */
export interface Camera extends Point {
  zoom: number;
}

export interface Size {
  width: number;
  height: number;
}

export const WHOLE: Camera = { x: 0.5, y: 0.5, zoom: 1 };
const MAX_ZOOM = 40;
/** Free space around the full map, for half a cover at each side. The buttons are at the top. */
const MARGIN = { side: 30, top: 88, bottom: 30 };

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function limit(camera: Camera): Camera {
  const zoom = clamp(camera.zoom, 1, MAX_ZOOM);
  // At zoom 1 the map stays in place. With more zoom, a track at the edge can come near the middle.
  const edge = Math.max(0, 0.5 / zoom - 0.35 * (1 - 1 / zoom));
  return { x: clamp(camera.x, edge, 1 - edge), y: clamp(camera.y, edge, 1 - edge), zoom };
}

/** Where the full map is on the screen: its corner and its size in pixels. */
export function placeMap(camera: Camera, size: Size): { origin: Point; scale: Point } {
  const width = Math.max(1, size.width - 2 * MARGIN.side);
  const height = Math.max(1, size.height - MARGIN.top - MARGIN.bottom);
  const scale = { x: width * camera.zoom, y: height * camera.zoom };
  return { scale, origin: { x: MARGIN.side + width / 2 - camera.x * scale.x, y: MARGIN.top + height / 2 - camera.y * scale.y } };
}

export function toScreen(camera: Camera, size: Size, { x, y }: Point): Point {
  const { origin, scale } = placeMap(camera, size);
  return { x: origin.x + x * scale.x, y: origin.y + y * scale.y };
}

export function toMap(camera: Camera, size: Size, { x, y }: Point): Point {
  const { origin, scale } = placeMap(camera, size);
  return { x: (x - origin.x) / scale.x, y: (y - origin.y) / scale.y };
}

/** Zoom while the map position under `at` stays under `at`. */
export function zoomAt(camera: Camera, size: Size, at: Point, factor: number): Camera {
  const fixed = toMap(camera, size, at);
  const zoomed = { ...camera, zoom: clamp(camera.zoom * factor, 1, MAX_ZOOM) };
  const moved = toMap(zoomed, size, at);
  return limit({ zoom: zoomed.zoom, x: camera.x + fixed.x - moved.x, y: camera.y + fixed.y - moved.y });
}

export function panBy(camera: Camera, size: Size, dx: number, dy: number): Camera {
  const { scale } = placeMap(camera, size);
  return limit({ ...camera, x: camera.x - dx / scale.x, y: camera.y - dy / scale.y });
}

/** One step of a soft move. `share` 1 is the goal. */
export function towards(from: Camera, goal: Camera, share: number): Camera {
  const zoom = from.zoom * (goal.zoom / from.zoom) ** share;
  return { x: from.x + (goal.x - from.x) * share, y: from.y + (goal.y - from.y) * share, zoom };
}

export const isNear = (a: Camera, b: Camera) => Math.hypot(a.x - b.x, a.y - b.y) * b.zoom < 0.0004 && Math.abs(a.zoom / b.zoom - 1) < 0.001;
