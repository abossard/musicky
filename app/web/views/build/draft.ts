import { draftSet, energyOf, suggest, tempoChange, type Suggestion } from '../../../core/fit';
import type { SetItem, Track } from '../../../core/types';

export interface Goal {
  amount: number;
  unit: 'tracks' | 'minutes';
}

export const LIMITS = { tracks: { min: 2, max: 200 }, minutes: { min: 10, max: 720 } };

const meanSeconds = (tracks: Track[]) => tracks.reduce((sum, t) => sum + t.duration, 0) / Math.max(1, tracks.length);
const countFor = (goal: Goal, seconds: number) => (goal.unit === 'tracks' ? goal.amount : Math.max(1, Math.round((goal.amount * 60) / seconds)));

/** A quick answer to "how many tracks is that?", before the draft exists. */
export const estimateCount = (goal: Goal, pool: Track[]) => (pool.length ? countFor(goal, meanSeconds(pool)) : 0);

/** The largest tempo change, in percent, from the usual tempo of the pool to a track of the draft. */
const TEMPO_RANGE = 6;

/** The tracks around the usual tempo. A draft that starts at a rare tempo soon finds no track that fits. */
function nearUsualTempo(pool: Track[], count: number): Track[] {
  const usual = pool.map((t) => t.grid.bpm).toSorted((a, b) => a - b)[pool.length >> 1];
  const near = pool.filter((t) => Math.abs(tempoChange(usual, t.grid.bpm)) <= TEMPO_RANGE);
  return near.length >= count * 2 ? near : pool;
}

export function draft(goal: Goal, pool: Track[], phases: string[]): SetItem[] {
  const make = (count: number) => draftSet(nearUsualTempo(pool, count), phases, count);
  const first = make(estimateCount(goal, pool));
  if (goal.unit === 'tracks' || !first.length) return first;
  // The picked tracks can be longer or shorter than the average of the pool.
  const byId = new Map(pool.map((t) => [t.id, t]));
  const count = countFor(goal, meanSeconds(first.map((s) => byId.get(s.id)!)));
  return count === first.length ? first : make(count);
}

export const WISHES = ['calmer', 'same', 'more'] as const;
export type Wish = (typeof WISHES)[number];

/** The best tracks to play after `from`. A calmer or a stronger track must have a known energy. */
export function nextTracks(from: Track, pool: Track[], used: Track[], wish: Wish, count: number): Suggestion[] {
  if (wish === 'same') return suggest(from, pool, used, energyOf(from), count);
  const side = wish === 'more' ? 1 : -1;
  const right = pool.filter((t) => t.energy != null && (t.energy - energyOf(from)) * side > 0);
  return suggest(from, right, used, energyOf(from) + side, count);
}
