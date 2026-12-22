import { barAt, barTime } from '../core/bars';
import type { Grid, Lane } from '../core/types';

/**
 * Two errors of an older analysis: for 46 of 931 tracks the bars stop before the end of the sound, and for 7 tracks no bar has a level.
 * The waveform and the curves of the stems have the whole track, so the levels that are missing come from there.
 */

/** Loudness over time, with `rate` values for each second. */
export interface Curve {
  rate: number;
  values: ArrayLike<number>;
}

export type Levels = Partial<Record<Lane, (number | null)[]>>;

const SILENCE = 0.01;
/** Level 0 is this many dB below level 1. MIX_RANGE_DB and STEM_RANGE_DB in features.py. */
const MIX_RANGE = 24;
const STEM_RANGE = 36;

/** The full bars from bar 1 to the last sound. */
export function barsToEnd(grid: Grid, { rate, values }: Curve): number {
  const all = Array.from(values);
  const top = all.reduce((a, b) => Math.max(a, b), 0);
  return Math.floor(barAt(grid, (all.findLastIndex((v) => v > SILENCE * top) + 1) / rate));
}

/** The loudness of each bar in dB. */
export function loudnessOfBars({ rate, values }: Curve, grid: Grid, bars: number): number[] {
  const place = (bar: number) => Math.max(0, Math.min(values.length, Math.round(barTime(grid, bar) * rate)));
  return Array.from({ length: bars }, (_, bar) => {
    const [from, to] = [place(bar), place(bar + 1)];
    let power = 0;
    for (let i = from; i < to; i++) power += values[i] ** 2;
    return 10 * Math.log10(power / Math.max(1, to - from) + 1e-6);
  });
}

const percentile = (values: number[], share: number) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) * share)];

/** Puts loudness on the scale of the levels that are known. Without known levels, the loud bars have level 1. */
function scaleOf(pairs: { level: number | null; loudness: number }[], range: number): (loudness: number) => number {
  const known = pairs.flatMap(({ level, loudness }) => (level != null && level > 0.05 && level < 0.95 ? [level - loudness / range] : []));
  const zero = known.length ? percentile(known, 0.5) : 1 - percentile(pairs.map((p) => p.loudness), 0.95) / range;
  return (loudness) => Math.max(0, Math.min(1, zero + loudness / range));
}

/** Levels for all bars. A level that the analysis measured stays. `loudness` has one value for each bar, for the lanes that have a curve. */
export function completeLevels(levels: Levels, bars: number, loudness: Partial<Record<Lane, number[]>>): Levels {
  const pairs = (lane: Lane) => (loudness[lane] ?? []).map((value, bar) => ({ level: levels[lane]?.[bar] ?? null, loudness: value }));
  const lanes = Object.keys(levels) as Lane[];
  const mix = scaleOf(pairs('loud'), MIX_RANGE);
  const stems = scaleOf(lanes.filter((lane) => lane !== 'loud').flatMap(pairs), STEM_RANGE);
  return Object.fromEntries(lanes.map((lane) => {
    const scale = lane === 'loud' ? mix : stems;
    return [lane, Array.from({ length: bars }, (_, bar) => levels[lane]![bar] ?? (loudness[lane] ? scale(loudness[lane][bar]) : null))];
  }));
}
