import { withEdit } from './edits';
import { sameData } from './session';
import type { GroupId, Person, SoundGroup, Track } from './types';

/* What the person sees: the source with their layer on top. */

/** A part of a track that can have a different value than the source. */
export type ChangedPart = 'grid' | 'sections' | 'tags' | 'cover' | 'group';

type Layer = Pick<Person, 'edits' | 'tags' | 'covers' | 'groups'>;

interface Shown {
  layer: readonly unknown[];
  track: Track;
  changed: readonly ChangedPart[];
}

/** The last result for each track of the library. So a track keeps its object until its own layer changes. */
const known = new WeakMap<Track, Shown>();

const UNCHANGED: readonly ChangedPart[] = [];

function shown(source: Track, { edits, tags, covers, groups: { moves, merged } }: Layer): Shown {
  const edit = edits[source.id];
  const ownTags = tags[source.id];
  const group: GroupId | null = moves[source.id] ?? merged?.[source.group ?? NaN] ?? source.group;
  const ownCover = source.artwork && covers[source.id];
  if (!edit && !ownTags && !ownCover && group === source.group) return { layer: [], track: source, changed: UNCHANGED };
  const layer = [edit, ownTags, ownCover, group];
  const last = known.get(source);
  if (last?.layer.every((value, i) => value === layer[i])) return last;
  const hasTags = ownTags && !sameData(ownTags, source.tags);
  const changed: ChangedPart[] = [];
  // The person can say that the grid of the analysis is correct. Then it is an edit, but it is not a change.
  if (edit?.grid && (edit.grid.period !== source.grid.period || edit.grid.firstDownbeat !== source.grid.firstDownbeat)) changed.push('grid');
  if (edit?.sections) changed.push('sections');
  if (hasTags) changed.push('tags');
  if (ownCover) changed.push('cover');
  if (group !== source.group) changed.push('group');
  const track = changed.length ? { ...withEdit(source, edit), tags: hasTags ? ownTags : source.tags, cover: ownCover ? source.artwork!.file : source.cover, group } : source;
  const next = { layer, track, changed };
  known.set(source, next);
  return next;
}

/** The track as the person sees it. */
export const shownTrack = (source: Track, layer: Layer): Track => shown(source, layer).track;

/** The parts of a track that the person changed. The same answer is the same object. */
export const changedParts = (source: Track, layer: Layer): readonly ChangedPart[] => shown(source, layer).changed;

/** The groups that have tracks, with the names of the person. A merged group has no tracks. `tracks` are the tracks as the person sees them. */
export function shownGroups(groups: SoundGroup[], { groups: { names, added } }: Layer, tracks: Track[]): SoundGroup[] {
  const used = new Set(tracks.map((t) => t.group));
  return [...groups, ...added.map((id) => ({ id, name: '', words: [] }))]
    .filter((g) => used.has(g.id))
    .map((g) => ({ ...g, name: names[g.id] ?? g.name }));
}
