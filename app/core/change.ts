import { barAt, barLength } from './bars';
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

/** The part of a link that says where the change is. What is missing or null, Musicky chooses. */
export type Wanted = Pick<Link, 'out' | 'in' | 'bars'>;

/** The first song plays alone before the change, and the second one after it, for this number of bars when it is heard. */
export const AROUND = 8;
/** The longest change, in bars. */
export const MOST_BARS = 32;
/** The server cuts excerpts up to this length, in seconds. */
export const LONGEST_EXCERPT = 120;

function foldOf(from: Track, to: Track): number {
  const size = (fold: number) => Math.abs(Math.log2((to.grid.period * fold) / from.grid.period));
  return [1, 2, 0.5].reduce((best, fold) => (size(fold) < size(best) ? fold : best));
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const barOf = (track: Track, seconds: number) => clamp(Math.round(barAt(track.grid, seconds)), 0, track.bars - 1);

/** The best changes that Musicky found. They depend only on the two songs, and the search looks at some hundred places. */
const found = new WeakMap<Track, WeakMap<Track, Change>>();

/**
 * How `from` goes into `to`. The choice of the person in the link goes first. Musicky chooses the rest.
 * `from` cannot go out before the bar `earliest`, for example because it plays now and this bar comes next. Then a later place is the best one.
 */
export function changeBetween(from: Track, to: Track, link?: Wanted | null, earliest = 0): Change {
  const change = usualChange(from, to, link);
  return change.out >= earliest ? change : bestChange(from, to, { out: null, in: change.in, bars: null }, earliest);
}

function usualChange(from: Track, to: Track, link?: Wanted | null): Change {
  if (link && (link.out != null || link.in != null || link.bars != null)) {
    return bestChange(from, to, {
      out: link.out == null ? null : barOf(from, link.out),
      in: link.in == null ? null : barOf(to, link.in),
      bars: link.bars ?? null,
    });
  }
  const after = found.get(from) ?? new WeakMap<Track, Change>();
  found.set(from, after);
  const known = after.get(to) ?? bestChange(from, to, { out: null, in: null, bars: null });
  after.set(to, known);
  return known;
}

/** The change after the person moved it. It stays inside both songs. */
export function fitInside(from: Track, to: Track, change: Change): Change {
  const { fold } = change;
  const out = clamp(change.out, 0, from.bars - 1);
  const start = clamp(change.in, 0, to.bars - 1);
  return { out, in: start, bars: clamp(change.bars, 1, Math.max(1, longest(from, to, out, start, fold))), fold };
}

/** The first song has these bars after `out`. The second one must play for some time after the change. */
function longest(from: Track, to: Track, out: number, start: number, fold: number): number {
  const bar = Math.max(barLength(from.grid), barLength(to.grid) * fold);
  return Math.floor(Math.min(MOST_BARS, from.bars - out, (to.bars - start) / fold - 1, LONGEST_EXCERPT / bar - AROUND));
}

const levelAt = (lane: string | undefined, bar: number) => (lane && bar >= 0 && bar < lane.length ? lane.charCodeAt(bar) - 48 : 0);
function meanOf(lane: string, from: number, to: number): number {
  let sum = 0;
  for (let bar = from; bar < to; bar++) sum += levelAt(lane, bar);
  return sum / Math.max(1, to - from);
}

const SINGS = 5;
const KICKS = 5;

/** The bars of a change in which both voices sing. Null when the stems of a song are not measured. */
export function voicesIn(from: Track, to: Track, { out, in: start, bars, fold }: Change): number[] | null {
  if (!from.vocal || !to.vocal) return null;
  return Array.from({ length: bars }, (_, i) => i).filter((i) => levelAt(from.vocal, out + i) >= SINGS && levelAt(to.vocal, start + Math.floor(i * fold)) >= SINGS);
}

/** The number of bars in which both voices sing. */
export const voicesTogether = (from: Track, to: Track, link?: Wanted | null): number | null => voicesIn(from, to, changeBetween(from, to, link))?.length ?? null;

/** Whole phrases. A long phrase is better when there is space for it. */
const PHRASES = [16, 8];
/** The first song plays at least this part, when the person did not choose a place. */
const PLAYS = 0.5;

/**
 * What makes a change bad. The unit is "one bar with two voices", so each number says how many of these bars it is worth.
 */
const COST = {
  /** No loud song in one bar, for each step of the level under 6. */
  hole: 0.12,
  /** A bar where no kick plays, and a bar where only one of the kicks plays. */
  noKick: 0.2,
  oneKick: 0.05,
  /** The change does not start and does not end where a section of the first song does. */
  noBorder: 2,
  /** The drop of the second song comes at a different moment than the end of the change: for each bar, and at most. */
  drop: 0.12,
  dropMost: 2.5,
  /** Its drop comes while the first song still plays. */
  dropInside: 1,
  /** The first song goes out before its last drop. */
  beforeDrop: 4,
  /** The music that nobody hears: all of the first song before its outro, or all of the second song. */
  lost: 9,
  skipped: 5,
  /** The second song is more quiet after the change than the first one before it, for each step of the level. */
  falls: 0.6,
  /** A change of only 8 bars. */
  short: 1,
};

/** The bars that are chosen already. Null: Musicky chooses. */
interface Choice {
  out: number | null;
  in: number | null;
  bars: number | null;
}

/** The places where a change can start: section borders, and one or two phrases before them. */
function outPlaces(from: Track, earliest: number): number[] {
  const last = from.bars - PHRASES[1];
  const borders = [...from.sections.map((s) => s.start), from.bars];
  const places = borders.flatMap((bar) => [bar, bar - 8, bar - 16]).filter((bar) => bar >= Math.max(earliest, from.bars * PLAYS) && bar <= last);
  return [...new Set(places)];
}

/** The places where the second song can start: its first bar, the sections up to its first drop, and one to four phrases before the drop. */
function inPlaces(to: Track): number[] {
  const drop = to.sections.find((s) => s.label === 'drop')?.start ?? 0;
  const places = [0, drop - 32, drop - 16, drop - 8, ...to.sections.map((s) => s.start)];
  return [...new Set(places.filter((bar) => bar >= 0 && bar <= Math.min(drop, to.bars / 2)))];
}

/** The best place at the borders of sections: no two voices, the kicks together, no hole, and little music lost. */
function bestChange(from: Track, to: Track, wanted: Choice, earliest = 0): Change {
  const fold = foldOf(from, to);
  const outs = wanted.out == null ? outPlaces(from, earliest) : [wanted.out];
  const ins = wanted.in == null ? inPlaces(to) : [wanted.in];
  const cost = costOf(from, to, fold);
  let best: Change | null = null;
  let lowest = Infinity;
  for (const out of outs) {
    for (const start of ins) {
      const most = longest(from, to, out, start, fold);
      const lengths = wanted.bars == null ? PHRASES.filter((bars) => bars <= most) : [Math.min(wanted.bars, most)];
      for (const bars of lengths) {
        const change = { out, in: start, bars, fold };
        const now = bars < 1 ? Infinity : cost(change);
        if (now < lowest) [best, lowest] = [change, now];
      }
    }
  }
  return best ?? shortChange(from, to, wanted, fold, earliest);
}

/** A song is too short for whole phrases. The change is as long as it can be, up to half of a song. */
function shortChange(from: Track, to: Track, wanted: Choice, fold: number, earliest: number): Change {
  const start = wanted.in ?? 0;
  const most = longest(from, to, wanted.out ?? Math.max(earliest, Math.floor(from.bars / 2)), start, fold);
  const bars = wanted.bars ?? [16, 8, 4, 2].find((n) => n <= Math.min(most, (to.bars - start) / fold / 2)) ?? 1;
  return fitInside(from, to, { out: wanted.out ?? from.bars - bars, in: start, bars, fold });
}

function costOf(from: Track, to: Track, fold: number): (change: Change) => number {
  const borders = new Set(from.sections.flatMap((s) => [s.start, s.end]));
  const lastDrop = from.sections.findLast((s) => s.label === 'drop')?.start ?? 0;
  const outro = from.sections.findLast((s) => s.label === 'outro')?.start ?? from.bars;
  const drop = to.sections.find((s) => s.label === 'drop')?.start;
  const voices = from.vocal && to.vocal;
  const kicks = from.kick && to.kick;
  return ({ out, in: start, bars }) => {
    const end = out + bars;
    const entry = start + bars * fold;
    let cost = bars < PHRASES[0] ? COST.short : 0;
    for (let i = 0; i < bars; i++) {
      const [a, b] = [out + i, start + Math.floor(i * fold)];
      if (voices && levelAt(from.vocal, a) >= SINGS && levelAt(to.vocal, b) >= SINGS) cost += 1;
      cost += Math.max(0, 6 - Math.max(levelAt(from.loud, a), levelAt(to.loud, b))) * COST.hole;
      if (!kicks) continue;
      const together = Number(levelAt(from.kick, a) >= KICKS) + Number(levelAt(to.kick, b) >= KICKS);
      cost += together === 0 ? COST.noKick : together === 1 ? COST.oneKick : 0;
    }
    if (!borders.has(out) && !borders.has(end)) cost += COST.noBorder;
    if (drop != null) cost += Math.min(COST.dropMost, (Math.abs(drop - entry) / fold) * COST.drop) + (drop > start && drop < entry ? COST.dropInside : 0);
    if (out < lastDrop) cost += COST.beforeDrop;
    cost += (Math.max(0, outro - end) / from.bars) * COST.lost;
    cost += (start / to.bars) * COST.skipped;
    cost += Math.max(0, meanOf(from.loud, out - 8, out) - meanOf(to.loud, entry, entry + 8)) * COST.falls;
    return cost;
  };
}
