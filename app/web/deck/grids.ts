import { barAt, barTime } from '../../core/bars';
import { changeGrid, compareGrids, type GridEdit } from '../../core/edits';
import type { Grid, Person, Track } from '../../core/types';

type Beats = Omit<Grid, 'confidence'>;

/** 'bar 1': the same beats, but the bars start on a different one. 'beats': the same tempo, but all beats are earlier or later. */
export type GridKind = 'bar 1' | 'beats' | 'tempo';

/** How two beat grids are different, or null when they are the same. */
export function kindOf(grid: Grid, other: Beats, duration: number): GridKind | null {
  const { same, bar1, offset } = compareGrids(grid, other, duration);
  if (same) return null;
  if (bar1 === null) return 'tempo';
  return Math.abs(offset) < 20 ? 'bar 1' : 'beats';
}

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
    ms ? `all beats ${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'earlier'}` : '',
  ].filter(Boolean).join(', ');
}

export interface GridQuestion {
  track: Track;
  kind: GridKind;
}

/** The tracks with a different beat grid in VirtualDJ for which the person did not decide. A decision is an edit of the beat grid, also when it keeps the grid of Musicky. */
export const gridQuestions = (tracks: Track[], edits: Person['edits']): GridQuestion[] =>
  tracks.flatMap((track) => {
    const kind = track.virtualDjGrid && !edits[track.id]?.grid && kindOf(track.grid, track.virtualDjGrid, track.duration);
    return kind ? [{ track, kind }] : [];
  });

export const fromVirtualDj = ({ bpm, period, firstDownbeat }: Beats): GridEdit => ({ source: 'virtualdj', bpm, period, firstDownbeat });
export const keepGrid = ({ bpm, period, firstDownbeat }: Grid): GridEdit => ({ source: 'person', bpm, period, firstDownbeat });

/** The beat that is nearest to this second is now the first beat of a bar. */
export const barStartsAt = (grid: Grid, seconds: number): GridEdit => changeGrid(grid, { beats: Math.round((barAt(grid, seconds) % 1) * 4) });

/** A new tempo. The bar that is nearest to this second stays at its place, so the person hears the change there. */
export const withTempo = (grid: Grid, bpm: number, seconds: number): GridEdit => ({ ...changeGrid(grid, { bpm }), firstDownbeat: barTime(grid, Math.round(barAt(grid, seconds))) });
