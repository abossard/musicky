import { tidy, type GridEdit, type SectionChange, type TrackEdit } from '../../core/edits';
import { orderFor } from '../../core/layers';
import { said } from '../../core/said';
import { sameData } from '../../core/session';
import { ALL_SONGS, type OneAction, type Track, type TrackId } from '../../core/types';
import { act, getState, sourceOf } from '../store';
import { copyOf, correctedBy, correctGrid, correctSections, withoutSection, type Corrected, type Sources } from './changes';
import type { Held } from './editing';

/* What the person does to a track in the deck. The files do not change. Each one is one step with undo. */

/** The track with all that decides how the person sees it. */
export function sourcesOf(track: Track): Sources {
  const { person } = getState();
  const source = sourceOf(track.id) ?? track;
  return { track, source, edit: person.edits[track.id] ?? {}, order: orderFor(source, person) };
}

/** False when nothing changed. */
function save(track: Track, make: (sources: Sources) => Corrected): boolean {
  const sources = sourcesOf(track);
  const { edit, order } = make(sources);
  const actions: OneAction[] = [];
  if (!sameData(edit, tidy(sources.edit))) actions.push({ type: 'edit', edits: { [track.id]: edit } });
  if (order !== sources.order) actions.push({ type: 'order', orders: { [track.id]: order } });
  if (!actions.length) return false;
  act(actions.length === 1 ? actions[0] : { type: 'together', name: said('core_step_edit_tracks', { count: 1 }), actions });
  return true;
}

export const changeSection = (track: Track, change: SectionChange) => save(track, (sources) => correctSections(sources, change));
export const bringSectionBack = (track: Track, index: number) => save(track, (sources) => withoutSection(sources, index));
export const setGrid = (track: Track, grid: GridEdit) => save(track, (sources) => correctGrid(sources, grid));
export const drop = (track: Track, held: Held) => save(track, (sources) => correctedBy(held, sources));
/** Musicky says nothing any more about the beat grid, the sections, or both. */
export const bringBack = (track: Track, part?: keyof TrackEdit) => save(track, ({ edit, order }) => ({ edit: part ? tidy({ ...edit, [part]: undefined }) : null, order }));
export const copySource = (track: Track, name: string) => save(track, (sources) => copyOf(sources, name));

/** Which source counts most, for this track or for all songs. Null: as for all songs, or as at the start. */
export const setOrder = (id: TrackId | typeof ALL_SONGS, order: string[] | null) => act({ type: 'order', orders: { [id]: order } });

/** A decision about the beat grid of many tracks is one step. It stays in the edit, also when the grid is the one that the track had. */
export const decideGrids = (grids: [TrackId, GridEdit][]) => act({ type: 'edit', edits: Object.fromEntries(grids.map(([id, grid]) => [id, { ...getState().person.edits[id], grid }])) });
