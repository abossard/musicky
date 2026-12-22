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
