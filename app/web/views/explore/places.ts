import type { Point } from './camera';

/** A fast search for points on the map. */
export interface Places<T extends Point> {
  /** The nearest point inside an ellipse with the radius `rx` and `ry`. */
  near(at: Point, rx: number, ry: number): T | null;
}

export function indexPlaces<T extends Point>(points: readonly T[]): Places<T> {
  const side = Math.max(1, Math.ceil(Math.sqrt(points.length)));
  const cell = (value: number) => Math.max(0, Math.min(side - 1, Math.floor(value * side)));
  const cells: T[][] = Array.from({ length: side * side }, () => []);
  for (const point of points) cells[cell(point.y) * side + cell(point.x)].push(point);
  return {
    near(at, rx, ry) {
      let best: T | null = null;
      let distance = 1;
      for (let row = cell(at.y - ry); row <= cell(at.y + ry); row++) {
        for (let column = cell(at.x - rx); column <= cell(at.x + rx); column++) {
          for (const point of cells[row * side + column]) {
            const d = Math.hypot((point.x - at.x) / rx, (point.y - at.y) / ry);
            if (d < distance) {
              distance = d;
              best = point;
            }
          }
        }
      }
      return best;
    },
  };
}

/** Is the point inside the closed line? */
export function isInside(line: readonly Point[], { x, y }: Point): boolean {
  let inside = false;
  for (let i = 0, j = line.length - 1; i < line.length; j = i++) {
    const a = line[i];
    const b = line[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
