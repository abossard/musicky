import type { Point, Size } from './camera';

/** A text box on the screen. `x` and `y` are its top left corner. */
export interface Box extends Point, Size {}

const GAP = 4;
const MAX_SHIFT = 70;

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;

/**
 * Give each name a place near its point, so that no name covers a different one. The first names get the best places.
 * A name moves only up or down. Null: there is no free place near it, or its point is not in view.
 */
export function placeNames(names: readonly { at: Point; width: number }[], height: number, screen: Size): (Box | null)[] {
  const taken: Box[] = [];
  return names.map(({ at, width }) => {
    if (at.x < 0 || at.y < 0 || at.x > screen.width || at.y > screen.height) return null;
    const x = Math.max(GAP, Math.min(screen.width - width - GAP, at.x - width / 2));
    const wanted = at.y - height / 2;
    const beside = taken.flatMap((box) => [box.y - height - GAP - 1, box.y + box.height + GAP + 1]);
    const free = [wanted, ...beside]
      .map((y) => ({ x, y, width, height }))
      .filter((box) => box.y >= 0 && box.y + height <= screen.height && Math.abs(box.y - wanted) <= MAX_SHIFT && !taken.some((other) => overlaps(box, other)))
      .sort((a, b) => Math.abs(a.y - wanted) - Math.abs(b.y - wanted))[0];
    if (free) taken.push(free);
    return free ?? null;
  });
}
