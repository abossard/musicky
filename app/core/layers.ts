import { analysisOn, orderOf, sameSections, withEdit } from './edits';
import { ALL_SONGS, type Person, type SetItem, type Track } from './types';

/* What the person sees: the source with their layer on top. */

/** A part of a track that can have a different value than the source. */
export type ChangedPart = 'grid' | 'sections' | 'tags' | 'cover';

type Layer = Pick<Person, 'edits' | 'orders' | 'tags' | 'covers'>;

/** The sources of the beat grid and the sections of this track, the first one counts most. */
export const orderFor = (track: Track, { orders }: Pick<Person, 'orders'>): string[] => orderOf(track, orders[track.id] ?? orders[ALL_SONGS]);

interface Shown {
  layer: readonly unknown[];
  track: Track;
  changed: readonly ChangedPart[];
}

/** The last result for each track of the library. So a track keeps its object until its own layer changes. */
const known = new WeakMap<Track, Shown>();

const UNCHANGED: readonly ChangedPart[] = [];

/** A file can have the tags in a different order, because the phase of the set is its first hashtag. */
const sameWords = (a: string[], b: string[]) => a.length === b.length && a.every((word) => b.includes(word));

function shown(source: Track, person: Layer): Shown {
  const { edits, orders, tags, covers } = person;
  const edit = edits[source.id];
  const ownTags = tags[source.id];
  const ownCover = source.artwork && covers[source.id];
  const order = orders[source.id] ?? orders[ALL_SONGS];
  if (!edit && !order && !source.others && !ownTags && !ownCover) return { layer: [], track: source, changed: UNCHANGED };
  const layer = [edit, order, ownTags, ownCover];
  const last = known.get(source);
  if (last?.layer.every((value, i) => value === layer[i])) return last;
  const hasTags = ownTags && !sameWords(ownTags, source.tags);
  const changed: ChangedPart[] = [];
  const corrected = withEdit(source, edit, orderFor(source, person));
  // The person can say that the analysis is correct. Then it is a correction, but it is not a change.
  if (corrected !== source) {
    if (corrected.grid.period !== source.grid.period || corrected.grid.firstDownbeat !== source.grid.firstDownbeat) changed.push('grid');
    if (!sameSections(corrected.sections, analysisOn(corrected.grid, source).sections)) changed.push('sections');
  }
  if (hasTags) changed.push('tags');
  if (ownCover) changed.push('cover');
  const track = corrected !== source || changed.length ? { ...corrected, tags: hasTags ? ownTags : source.tags, cover: ownCover ? source.artwork!.file : source.cover } : source;
  const next = { layer, track, changed };
  known.set(source, next);
  return next;
}

/** The track as the person sees it. */
export const shownTrack = (source: Track, layer: Layer): Track => shown(source, layer).track;

/** The parts of a track that the person changed. The same answer is the same object. */
export const changedParts = (source: Track, layer: Layer): readonly ChangedPart[] => shown(source, layer).changed;

/** The songs that are not in the set, and whose tags are different from the ones in the file. */
export function taggedOutside(sources: Track[], set: SetItem[], person: Layer): Track[] {
  const inSet = new Set(set.map((item) => item.id));
  return sources.filter((t) => !inSet.has(t.id) && changedParts(t, person).includes('tags'));
}
