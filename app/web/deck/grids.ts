import { barAt, barTime } from '../../core/bars';
import { changeGrid, compareGrids, otherGrids, type GridDifference, type GridEdit, type TrackEdit } from '../../core/edits';
import type { Grid, Person, Track } from '../../core/types';

type Beats = Omit<Grid, 'confidence'>;

/** 'bar 1': the same beats, but the bars start on a different one. 'beats': the same tempo, but all beats are earlier or later. */
export type GridKind = 'bar 1' | 'beats' | 'tempo';

const SAME_BEATS = 20;
const kindOf = ({ bar1, offset }: GridDifference): GridKind => (bar1 === null ? 'tempo' : Math.abs(offset) < SAME_BEATS ? 'bar 1' : 'beats');

const about = (ratio: number, wanted: number) => Math.abs(ratio / wanted - 1) < 0.01;

/** What changes when the track takes the other beat grid, such as "bar 1 is 2 beats later, all beats 24 ms earlier". */
export function differenceWords(grid: Grid, other: Beats, duration: number): string {
  const { tempo, offset, bar1, same } = compareGrids(grid, other, duration);
  if (same) return 'the same beats';
  if (bar1 === null) {
    const ratio = other.bpm / grid.bpm;
    if (about(ratio, 0.5)) return 'half the tempo';
    if (about(ratio, 2)) return 'double the tempo';
    const by = Math.abs(tempo);
    return `${by < 1 ? by.toFixed(2) : by.toFixed(1)} BPM ${tempo > 0 ? 'faster' : 'slower'}`;
  }
  const ms = Math.round(offset);
  return [
    bar1 === 3 ? 'bar 1 is 1 beat earlier' : bar1 ? `bar 1 is ${bar1} beat${bar1 > 1 ? 's' : ''} later` : '',
    // Next to a different bar 1, some milliseconds are not worth a word.
    Math.abs(ms) >= (bar1 ? 5 : 1) ? `all beats ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'}` : '',
  ].filter(Boolean).join(', ');
}

export interface GridQuestion {
  track: Track;
  kind: GridKind;
}

/** The tracks with a different beat grid in VirtualDJ for which the person did not decide, the strongest difference first. A decision is an edit of the beat grid, also when it keeps the grid of Musicky. */
export const gridQuestions = (tracks: Track[], edits: Person['edits']): GridQuestion[] =>
  otherGrids(tracks).filter(({ track }) => !edits[track.id]?.grid).map(({ track, difference }) => ({ track, kind: kindOf(difference) }));

/** What the person decided about the beat grid of a track. Null: nothing yet. `source` is the track without the edit. */
export function decisionOf({ grid }: Track, edit: TrackEdit | undefined): 'kept' | GridEdit['source'] | null {
  if (!edit?.grid) return null;
  return sameBeats(edit.grid, grid) ? 'kept' : edit.grid.source;
}

/** The same grid, not only a grid that sounds the same. */
export const sameBeats = (a: Pick<Grid, 'period' | 'firstDownbeat'>, b: Pick<Grid, 'period' | 'firstDownbeat'>) => a.period === b.period && Math.abs(a.firstDownbeat - b.firstDownbeat) < 1e-6;

export const fromVirtualDj = ({ bpm, period, firstDownbeat }: Beats): GridEdit => ({ source: 'virtualdj', bpm, period, firstDownbeat });
export const keepGrid = ({ bpm, period, firstDownbeat }: Grid): GridEdit => ({ source: 'person', bpm, period, firstDownbeat });

/** The beat that is nearest to this second is now the first beat of a bar. */
export const barStartsAt = (grid: Grid, seconds: number): GridEdit => changeGrid(grid, { beats: Math.round((barAt(grid, seconds) % 1) * 4) });

/** A new tempo. The bar that is nearest to this second stays at its place, so the person hears the change there. */
export const withTempo = (grid: Grid, bpm: number, seconds: number): GridEdit => ({ ...changeGrid(grid, { bpm }), firstDownbeat: barTime(grid, Math.round(barAt(grid, seconds))) });
