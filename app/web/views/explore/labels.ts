import type { Point, Size } from './camera';

/** A text box on the screen. `x` and `y` are its top left corner. */
export interface Box extends Point, Size {}

const GAP = 4;

export const overlaps = (a: Box, b: Box) =>
  a.x < b.x + b.width + GAP && b.x < a.x + a.width + GAP && a.y < b.y + b.height + GAP && b.y < a.y + a.height + GAP;
