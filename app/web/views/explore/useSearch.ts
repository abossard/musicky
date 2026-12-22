import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { withoutCopies, type Fit } from '../../../core/fit';
import { EMPTY_SESSION, inScope } from '../../../core/session';
import type { GroupId, Track, TrackId } from '../../../core/types';
import { act, useStore } from '../../store';
import { genresOf, matcher, sortTracks, tagsOf, type Sort } from './find';
import type { Measure } from './tone';

/** What the person looks for, and how the result looks. */
export interface Search {
  text: string;
  tags: string[];
  group: GroupId | null;
  /** Show only tracks without a place on the map. */
  unplaced: boolean;
  sort: Sort;
  /** The reference for the sort "Good next track". It stays the same while the person listens to the results. */
  after: TrackId | null;
  measure: Measure;
  /** The groups, tags and genres to choose from are in view. */
  filterOpen: boolean;
}

export interface Result {
  /** The tracks in the folders of the session, each song file only once. */
  inFolders: Track[];
  /** The folders of the session. Empty: all folders. */
  folders: string[];
  /** The number of tracks that match the text, but a filter hides them. */
  hidden: number;
  tags: { tag: string; count: number }[];
  /** The most used genres. They filter in the same way as the tags. */
  genres: { tag: string; count: number }[];
  /** The number of tracks without a place on the map. */
  unplaced: number;
  /** The tracks that match, in the order of the sort. */
  found: Track[];
  /** The same tracks, for a fast test. */
  shown: ReadonlySet<TrackId>;
  /** How well each track follows the reference. Only for the sort "Good next track". */
  fits: Map<TrackId, Fit> | null;
  after: Track | null;
}

const ALL = { text: '', tags: [], group: null, unplaced: false };
const START: Search = { ...ALL, sort: 'name', after: null, measure: 'energy', filterOpen: false };
const KEY = 'musicky.explore';

/** The search stays the same after a different step and after a restart. Filters for things that are gone have no effect. `clearFilters` keeps the text when it finds something. */
export function useSearch() {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const groups = useStore((s) => s.groups);
  const scope = useStore((s) => s.session.state.scope);
  const set = useStore((s) => s.session.state.set);
  const [wanted, setWanted] = useState((): Search => ({ ...START, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }));
  const change = useCallback((part: Partial<Search>) => setWanted((old) => ({ ...old, ...part })), []);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(wanted)), [wanted]);

  const songs = useMemo(() => {
    const keep = new Set(set.map((item) => item.id));
    const inFolders = withoutCopies(tracks.filter((t) => inScope(t, { ...EMPTY_SESSION, scope })), keep);
    return { inFolders, everywhere: scope.length ? withoutCopies(tracks, keep) : inFolders };
  }, [tracks, scope, set]);
  const { inFolders } = songs;
  const allTags = useMemo(() => tagsOf(inFolders), [inFolders]);
  const genres = useMemo(() => genresOf(inFolders), [inFolders]);
  const unplacedCount = useMemo(() => inFolders.filter((t) => t.x == null).length, [inFolders]);

  const { sort } = wanted;
  const group = groups.some((g) => g.id === wanted.group) ? wanted.group : null;
  const unplaced = wanted.unplaced && unplacedCount > 0;
  const tags = useMemo(() => wanted.tags.filter((tag) => [...allTags, ...genres].some((known) => known.tag === tag)), [wanted.tags, allTags, genres]);
  const after = byId.get(wanted.after ?? '') ?? null;

  const setTracks = useMemo(() => set.flatMap((item) => byId.get(item.id) ?? []), [set, byId]);
  const sorted = useMemo(() => sortTracks(inFolders, sort, after, setTracks), [inFolders, sort, after, setTracks]);
  // The text field shows each key at once. The result follows when the browser has time.
  const text = useDeferredValue(wanted.text);
  const shown = useMemo(() => {
    const matches = matcher(text, tags);
    return new Set(inFolders.filter((t) => (group == null || t.group === group) && (!unplaced || t.x == null) && matches(t)).map((t) => t.id));
  }, [inFolders, text, tags, group, unplaced]);
  const found = useMemo(() => sorted.tracks.filter((t) => shown.has(t.id)), [sorted, shown]);

  const hidden = useMemo(() => songs.everywhere.filter(matcher(text, [])).length - found.length, [songs, text, found]);

  const search: Search = { ...wanted, group, unplaced, tags };
  const result: Result = { inFolders, folders: scope, hidden, tags: allTags, genres, unplaced: unplacedCount, found, shown, fits: sorted.fits, after };
  const clearFilters = () => {
    change({ ...ALL, text: hidden ? wanted.text : '' });
    if (scope.length) act({ type: 'scope', folders: [] });
  };
  return { search, result, change, clearFilters };
}
