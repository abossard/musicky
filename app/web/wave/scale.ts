import type { Change } from '../gestures';
import { changeSpan, type Span } from '../draw/span';

/** In CSS pixels, from the upper left corner of the canvas. */
export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A part of the time on a part of the canvas. */
export interface Scale {
  box: Box;
  /** The second at the left side. */
  from: number;
  /** CSS pixels for each second. */
  pps: number;
}

export const xOf = ({ box, from, pps }: Scale, seconds: number) => box.x + (seconds - from) * pps;
export const secondsAt = ({ box, from, pps }: Scale, x: number) => from + (x - box.x) / pps;

/** The left side is always on a pixel of the screen, so a picture that moves does not flicker. */
export function scaleOf(box: Box, [from, to]: Span, ratio: number): Scale {
  const pps = box.width / (to - from);
  return { box, from: Math.round(from * pps * ratio) / (pps * ratio), pps };
}

/** Pixels for each second in the nearest view. The curve has nothing finer. */
const NEAREST = 640;
/** The playhead of a track that plays stays at this share of the picture. */
const LEAD = 1 / 3;

/**
 * The seconds in view after a gesture: what is under the fingers stays under them.
 * There is free space before the start and after the end, so both can come to the place of the playhead. When the full track is in view, there is none.
 */
export function moveSpan(span: Span, box: Box, change: Change, length: number): Span {
  const at = { x: change.at.x - box.x, y: 0 };
  return insideTrack(changeSpan(span, box.width, { ...change, at }, { least: box.width / NEAREST, most: length }), length);
}

function insideTrack([from, to]: Span, length: number): Span {
  const size = to - from;
  const free = size * LEAD * Math.max(0, 1 - size / length);
  const start = Math.max(-free, Math.min(length - size + 2 * free, from));
  return [start, start + size];
}
