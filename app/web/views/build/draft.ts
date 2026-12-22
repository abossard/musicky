import { draftSet, suggest, type Suggestion } from '../../../core/draft';
import { energyOf, tempoChange } from '../../../core/fit';
import type { SetItem, Track } from '../../../core/types';

export interface Goal {
  amount: number;
  unit: 'tracks' | 'minutes';
}

export const LIMITS = { tracks: { min: 2, max: 200 }, minutes: { min: 10, max: 720 } };

const meanSeconds = (tracks: Track[]) => tracks.reduce((sum, t) => sum + t.duration, 0) / Math.max(1, tracks.length);

/** A quick answer to "how many tracks is that?", before the draft exists. */
export function estimateCount({ amount, unit }: Goal, pool: Track[]): number {
  if (!pool.length) return 0;
  return unit === 'tracks' ? amount : Math.max(1, Math.round((amount * 60) / meanSeconds(pool)));
}

/** The largest tempo change, in percent, from the usual tempo of the pool to a track of the draft. */
const TEMPO_RANGE = 6;

const TRIES = 5;

/** The tracks around the usual tempo. A draft that starts at a rare tempo soon finds no track that fits. */
function nearUsualTempo(pool: Track[], count: number): Track[] {
  const usual = pool.map((t) => t.grid.bpm).toSorted((a, b) => a - b)[pool.length >> 1];
  const near = pool.filter((t) => Math.abs(tempoChange(usual, t.grid.bpm)) <= TEMPO_RANGE);
  return near.length >= count * 2 ? near : pool;
}

/** `chance`, from 0 to 1, makes a different draft. */
export function draft(goal: Goal, pool: Track[], phases: string[], chance = 0): SetItem[] {
  const make = (count: number) => draftSet(nearUsualTempo(pool, count), phases, count, chance);
  let best = make(estimateCount(goal, pool));
  if (goal.unit === 'tracks') return best;
  // The picked tracks can be longer or shorter than the average of the pool, so try again with more or fewer tracks.
  const byId = new Map(pool.map((t) => [t.id, t]));
  const missing = (set: SetItem[]) => goal.amount * 60 - set.reduce((sum, s) => sum + byId.get(s.id)!.duration, 0);
  const tried = new Set([best.length]);
  for (let tries = 0; best.length && tries < TRIES; tries++) {
    const more = Math.round(missing(best) / meanSeconds(best.map((s) => byId.get(s.id)!)));
    const count = [more, more - 1, more + 1].map((step) => best.length + step).find((n) => n > 0 && !tried.has(n));
    if (!more || !count) break;
    tried.add(count);
    const set = make(count);
    if (Math.abs(missing(set)) < Math.abs(missing(best))) best = set;
  }
  return best;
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
