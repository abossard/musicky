import { barLength, barTime, firstOf, highlightBar } from '../../core/bars';
import type { Track } from '../../core/types';

/** One excerpt of a track on the timeline of a mix. All values are in seconds. */
export interface Part {
  track: Track;
  /** The excerpt in the file. */
  from: number;
  to: number;
  /** Its start on the timeline. */
  at: number;
  /** 1.02 plays the excerpt 2% faster. The pitch does not change. */
  rate: number;
  fadeIn: number;
  fadeOut: number;
  /** Where on the timeline its bass comes in or goes out. Null: with the rest of the sound. */
  bassIn: number | null;
  bassOut: number | null;
}

const WHOLE = { at: 0, rate: 1, fadeIn: 0, fadeOut: 0, bassIn: null, bassOut: null };

export const endOf = (part: Part) => part.at + (part.to - part.from) / part.rate;

/** On the timeline, the time when this part becomes the one that the person follows. */
export const takesOver = (part: Part) => part.at + part.fadeIn / 2;

export const positionIn = (part: Part, time: number) => Math.min(part.to, part.from + Math.max(0, time - part.at) * part.rate);

/** Where a track starts without other wishes: 4 bars before its highlight. */
export const startOf = (track: Track) => Math.max(0, barTime(track.grid, Math.max(0, highlightBar(track) - 4)));

/**
 * The drop of a track for 8 bars, after one bar of lead. The lead overlaps the last bar of the part before,
 * and the drop falls exactly on the end of that part. So the drops follow each other on the beat, at any tempo.
 */
export function dropPart(track: Track, previous: Part | null): Part {
  const bar = barLength(track.grid);
  const first = highlightBar(track);
  const drop = barTime(track.grid, first);
  const to = barTime(track.grid, Math.min(track.bars, first + 8));
  const lead = Math.min(drop, previous?.fadeOut ?? bar);
  const hit = previous ? endOf(previous) : lead;
  return { ...WHOLE, track, from: drop - lead, to, at: hit - lead, fadeIn: previous ? lead : 0, fadeOut: Math.min(bar, to - drop) };
}

const LEAD = 8;
const AFTER = 8;

/** Bars of `to` that pass during one bar of `from`: 2 or 0.5 when half or double time needs the smaller change of tempo. */
export function foldOf(from: Track, to: Track): number {
  const change = (fold: number) => Math.abs(Math.log2((to.grid.period * fold) / from.grid.period));
  return [1, 2, 0.5].reduce((best, fold) => (change(fold) < change(best) ? fold : best));
}

/** The server cuts excerpts up to this length, in seconds. */
const LONGEST = 60;

/** A phrase, or a part of it when a track is short or very slow. */
function overlapBars(from: Track, to: Track, fold: number): number {
  const bar = Math.max(barLength(from.grid), barLength(to.grid) * fold);
  const most = Math.min(from.bars / 2, to.bars / fold / 2, LONGEST / bar - Math.max(LEAD, AFTER));
  return [16, 8, 4, 2].find((bars) => bars <= most) ?? 1;
}

/** How `from` goes into `to`. Both parts have the tempo of `from`, and their downbeats are at the same time. */
export function transitionParts(from: Track, to: Track): [Part, Part] {
  const bar = barLength(from.grid);
  const fold = foldOf(from, to);
  const overlap = overlapBars(from, to, fold);
  const outro = firstOf(from, 'outro')?.start ?? from.bars;
  const mix = Math.min(outro, from.bars - overlap);
  const lead = Math.min(LEAD, mix);
  const after = Math.min(AFTER, to.bars / fold - overlap);
  const swap = (lead + overlap / 2) * bar;
  return [
    { ...WHOLE, track: from, from: barTime(from.grid, mix - lead), to: barTime(from.grid, mix + overlap), fadeOut: overlap * bar, bassOut: swap },
    {
      ...WHOLE,
      track: to,
      from: barTime(to.grid, 0),
      to: barTime(to.grid, (overlap + after) * fold),
      at: lead * bar,
      rate: (to.grid.period * fold) / from.grid.period,
      fadeIn: overlap * bar,
      fadeOut: bar,
      bassIn: swap,
    },
  ].map(insideFile) as [Part, Part];
}

/** Some grids start a moment before the file. The part then starts later by the same time. */
const insideFile = (part: Part): Part => (part.from >= 0 ? part : { ...part, from: 0, at: part.at - part.from / part.rate });
