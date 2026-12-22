import type { Point, Size } from './camera';

/** A text box on the screen. `x` and `y` are its top left corner. */
export interface Box extends Point, Size {}

const GAP = 4;
const MAX_SHIFT = 70;

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;

const contains = (area: Box, { x, y }: Point) => x >= area.x && y >= area.y && x <= area.x + area.width && y <= area.y + area.height;

/**
 * Give each name a place near its point, so that no name covers a different one. The first names get the best places.
 * A name moves only up or down. Null: there is no free place near it, or its point is not in the area.
 */
export function placeNames(names: readonly { at: Point; width: number }[], height: number, area: Box, reserved: readonly Box[]): (Box | null)[] {
  const taken = [...reserved];
  return names.map(({ at, width }) => {
    if (!contains(area, at)) return null;
    const x = Math.max(area.x + GAP, Math.min(area.x + area.width - width - GAP, at.x - width / 2));
    const wanted = at.y - height / 2;
    const beside = taken.flatMap((box) => [box.y - height - GAP - 1, box.y + box.height + GAP + 1]);
    const free = [wanted, ...beside]
      .map((y) => ({ x, y, width, height }))
      .filter((box) => box.y >= area.y && box.y + height <= area.y + area.height && Math.abs(box.y - wanted) <= MAX_SHIFT && !taken.some((other) => overlaps(box, other)))
      .sort((a, b) => Math.abs(a.y - wanted) - Math.abs(b.y - wanted))[0];
    if (free) taken.push(free);
    return free ?? null;
  });
}
