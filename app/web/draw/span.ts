import type { Change } from '../gestures';

/** The part of a long picture that is in view, in seconds or in bars. */
export type Span = readonly [from: number, to: number];

/** Move and zoom as the fingers do: what is under them stays under them. `least` and `most` limit the length. */
export function changeSpan([from, to]: Span, width: number, { dx, zoom, at }: Pick<Change, 'dx' | 'zoom' | 'at'>, { least, most }: { least: number; most: number }): Span {
  const fixed = from + ((at.x - dx) / width) * (to - from);
  const length = Math.min(most, Math.max(least, (to - from) / zoom));
  const start = fixed - (at.x / width) * length;
  return [start, start + length];
}

/** Move the span so that its middle is at this place. */
export const centred = ([from, to]: Span, middle: number): Span => [middle - (to - from) / 2, middle + (to - from) / 2];

/** Move the span so that it is inside 0 and `end`. A span that is too long starts at 0. */
export function inside([from, to]: Span, end: number): Span {
  const start = Math.max(0, Math.min(from, end - (to - from)));
  return [start, start + to - from];
}
