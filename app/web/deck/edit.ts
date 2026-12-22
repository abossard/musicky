import { changeSections, tidy, type GridEdit, type SectionChange, type TrackEdit } from '../../core/edits';
import { sameData } from '../../core/session';
import type { Track, TrackId } from '../../core/types';
import { act, getState, sourceOf } from '../store';
import { editAfter, editGrid, editSections, originalSection } from './changes';
import type { Held } from './editing';

/* What the person does to a track in the deck. The files do not change. Each one is one step with undo. */

const editOf = (id: TrackId): TrackEdit => getState().person.edits[id] ?? {};

/** False when nothing changed. */
function save(track: Track, make: (source: Track, edit: TrackEdit) => TrackEdit | null): boolean {
  const [source, edit] = [sourceOf(track.id), editOf(track.id)];
  if (!source) return false;
  const next = make(source, edit);
  if (sameData(next, tidy(edit))) return false;
  act({ type: 'edit', edits: { [track.id]: next } });
  return true;
}

export const changeSection = (track: Track, change: SectionChange) => save(track, (source, edit) => editSections(source, edit, changeSections(track, change)));
export const bringSectionBack = (track: Track, index: number) => save(track, (source, edit) => editSections(source, edit, originalSection(track, source, index)));
export const setGrid = (track: Track, grid: GridEdit) => save(track, (source, edit) => editGrid(source, edit, grid));
export const drop = (track: Track, held: Held) => save(track, (source, edit) => editAfter(held, track, source, edit));
/** The beat grid, the sections, or both are as in the source again. */
export const bringBack = (track: Track, part?: keyof TrackEdit) => save(track, (_, edit) => (part ? tidy({ ...edit, [part]: undefined }) : null));

/** A decision about the beat grid of many tracks is one step. It stays in the edit, also when the grid is the one that the track had. */
export const decideGrids = (grids: [TrackId, GridEdit][]) => act({ type: 'edit', edits: Object.fromEntries(grids.map(([id, grid]) => [id, { ...editOf(id), grid }])) });
