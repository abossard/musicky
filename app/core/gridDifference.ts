import { firstBar } from './edits';
import { said, type Said } from './said';
import type { Grid, Track } from './types';

/* How two beat grids of one track are different, in numbers and in words. */

export interface GridDifference {
  /** BPM of the other grid minus this one. */
  tempo: number;
  /** How much later the beats of the other grid are, in milliseconds, in the middle of the track. */
  offset: number;
  /** How many beats later its bar 1 is, 0 to 3. Null when the tempo is different. */
  bar1: number | null;
  /** The longest way from a bar 1 of the other grid to the nearest bar 1 of this one, in beats, 0 to 2. Half and double the tempo have the same bars, so the way is short. */
  apart: number;
  same: boolean;
}

const SAME_TEMPO = 0.05;
const SAME_PLACE = 20;

type Beats = Omit<Grid, 'confidence'>;

/** Half and double tempo are the same music, counted in a different way. */
const sameCount = (ratio: number) => [2, 0.5].find((factor) => Math.abs(ratio / factor - 1) < 0.01) ?? 1;

/** With a different tempo, the bars go apart by the same time with each beat. So the longest way is at the start or at the end. */
function barsApart(grid: Grid, other: Beats, duration: number): number {
  const count = sameCount(other.period / grid.period);
  const bar = 4 * Math.min(1, count);
  const start = (firstBar(other) - grid.firstDownbeat) / grid.period;
  const nearest = start - Math.round(start / bar) * bar;
  const drift = duration * (1 / grid.period - count / other.period);
  return Math.min(bar / 2, Math.max(Math.abs(nearest), Math.abs(nearest + drift)));
}

/** How another beat grid, such as the one of VirtualDJ, sits on this one. */
export function compareGrids(grid: Grid, other: Beats, duration: number): GridDifference {
  const tempo = other.bpm - grid.bpm;
  const middle = other.firstDownbeat + Math.round(duration / 2 / (other.period * 4)) * other.period * 4;
  const beats = (middle - grid.firstDownbeat) / grid.period;
  const offset = (beats - Math.round(beats)) * grid.period * 1000;
  const bar1 = Math.abs(tempo) < SAME_TEMPO ? ((Math.round(beats) % 4) + 4) % 4 : null;
  return { tempo, offset, bar1, apart: barsApart(grid, other, duration), same: bar1 === 0 && Math.abs(offset) < SAME_PLACE };
}

/** The tracks where VirtualDJ has a different beat grid, the strongest difference first. */
export function otherGrids(tracks: Track[]): { track: Track; difference: GridDifference }[] {
  return tracks
    .flatMap((track) => (track.virtualDjGrid ? [{ track, difference: compareGrids(track.grid, track.virtualDjGrid, track.duration) }] : []))
    .filter(({ difference }) => !difference.same)
    .sort((a, b) => b.difference.apart - a.difference.apart);
}

const about = (ratio: number, wanted: number) => Math.abs(ratio / wanted - 1) < 0.01;

/** What changes when the track takes the other beat grid, such as "bar 1 is 2 beats later, all beats 24 ms earlier". */
export function differenceWords(grid: Grid, other: Beats, duration: number): Said {
  const { tempo, offset, bar1, same } = compareGrids(grid, other, duration);
  if (same) return said('core_same_beats');
  if (bar1 === null) {
    const ratio = other.bpm / grid.bpm;
    if (about(ratio, 0.5)) return said('core_half_tempo');
    if (about(ratio, 2)) return said('core_double_tempo');
    const by = Math.abs(tempo);
    const bpm = Number(by.toFixed(by < 1 ? 2 : 1));
    return tempo > 0 ? said('core_bpm_faster', { bpm }) : said('core_bpm_slower', { bpm });
  }
  const ms = Math.round(offset);
  const items = [
    bar1 === 3 ? said('core_bar_one_earlier', { count: 1 }) : bar1 ? said('core_bar_one_later', { count: bar1 }) : null,
    // Next to a different bar 1, some milliseconds are not worth a word.
    Math.abs(ms) >= (bar1 ? 5 : 1) ? (ms > 0 ? said('core_beats_later', { ms }) : said('core_beats_earlier', { ms: -ms })) : null,
  ].filter((item) => item !== null);
  return said('core_list', { items });
}
