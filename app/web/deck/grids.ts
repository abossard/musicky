import { barAt, barTime } from '../../core/bars';
import { changeGrid, type GridEdit, type TrackEdit } from '../../core/edits';
import { differenceWords, otherGrids, type GridDifference } from '../../core/gridDifference';
import { identityOf } from '../../core/songs';
import type { Grid, Person, Track } from '../../core/types';

type Beats = Omit<Grid, 'confidence'>;

/** 'bar 1': the same beats, but the bars start on a different one. 'beats': the same tempo, but all beats are earlier or later. */
export type GridKind = 'bar 1' | 'beats' | 'tempo';

const SAME_BEATS = 20;
const kindOf = ({ bar1, offset }: GridDifference): GridKind => (bar1 === null ? 'tempo' : Math.abs(offset) < SAME_BEATS ? 'bar 1' : 'beats');

export interface GridQuestion {
  track: Track;
  /** The other copies of this file with the same difference. One decision is for all of them. */
  copies: Track[];
  kind: GridKind;
}

/** The tracks with a different beat grid in VirtualDJ for which the person did not decide, the strongest difference first. A decision is an edit of the beat grid, also when it keeps the grid of Musicky. */
export function gridQuestions(tracks: Track[], edits: Person['edits']): GridQuestion[] {
  const questions = new Map<string, GridQuestion>();
  for (const { track, difference } of otherGrids(tracks)) {
    if (edits[track.id]?.grid) continue;
    const name = `${identityOf(track)} ${JSON.stringify(differenceWords(track.grid, track.virtualDjGrid!, track.duration))}`;
    const known = questions.get(name);
    if (known) known.copies.push(track);
    else questions.set(name, { track, copies: [], kind: kindOf(difference) });
  }
  return [...questions.values()];
}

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
