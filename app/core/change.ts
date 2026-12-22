import { barAt, barLength, firstOf } from './bars';
import type { Link } from './graph';
import type { Track } from './types';

/** The place where one song goes into the next one. */
export interface Change {
  /** The bar of the first song where the second one comes in. */
  out: number;
  /** The bar of the second song that plays there. */
  in: number;
  /** Both songs play for this number of bars of the first song. */
  bars: number;
  /** Bars of the second song that pass during one bar of the first one: 2 or 0.5 when half or double time needs the smaller change of tempo. */
  fold: number;
}

/** The first song plays alone before the change, and the second one after it, for this number of bars when it is heard. */
export const AROUND = 8;
/** The server cuts excerpts up to this length, in seconds. */
const LONGEST = 60;

function foldOf(from: Track, to: Track): number {
  const size = (fold: number) => Math.abs(Math.log2((to.grid.period * fold) / from.grid.period));
  return [1, 2, 0.5].reduce((best, fold) => (size(fold) < size(best) ? fold : best));
}

const barOf = (track: Track, seconds: number) => Math.max(0, Math.min(track.bars - 1, Math.round(barAt(track.grid, seconds))));

/**
 * How `from` goes into `to`: into the outro, for a phrase, from the first bar. A place in the link of the person goes before this rule.
 * The change is shorter when a song is short or very slow.
 */
export function changeBetween(from: Track, to: Track, link?: Pick<Link, 'out' | 'in'> | null): Change {
  const fold = foldOf(from, to);
  const start = link?.in == null ? 0 : barOf(to, link.in);
  const wanted = link?.out == null ? null : barOf(from, link.out);
  const bar = Math.max(barLength(from.grid), barLength(to.grid) * fold);
  const most = Math.min(wanted == null ? from.bars / 2 : from.bars - wanted, (to.bars - start) / fold / 2, LONGEST / bar - AROUND);
  const bars = most >= 16 ? 16 : most >= 8 ? 8 : most >= 4 ? 4 : most >= 2 ? 2 : 1;
  return { out: wanted ?? Math.min(firstOf(from, 'outro')?.start ?? from.bars, from.bars - bars), in: start, bars, fold };
}

const SINGS = '5'.charCodeAt(0);

/** The bars of the change in which both voices sing. Null when the stems of a song are not measured. */
export function voicesTogether(from: Track, to: Track, link?: Pick<Link, 'out' | 'in'> | null): number | null {
  if (!from.vocal || !to.vocal) return null;
  const change = changeBetween(from, to, link);
  let bars = 0;
  for (let i = 0; i < change.bars; i++) {
    if (from.vocal.charCodeAt(change.out + i) >= SINGS && to.vocal.charCodeAt(change.in + Math.floor(i * change.fold)) >= SINGS) bars++;
  }
  return bars;
}
