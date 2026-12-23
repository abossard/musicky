import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import type { Fit } from '../../../core/fit';
import { inScope } from '../../../core/session';
import { withoutCopies } from '../../../core/songs';
import { matchesWords } from '../../../core/tags';
import type { Track, TrackId } from '../../../core/types';
import { useArtists } from '../../artist/useArtists';
import { act, goTo, useStore } from '../../store';
import { usePad } from '../../toggleTag';
import { startSoundOnOpen } from './padStart';
import { genresOf, matcher, sortTracks, tagsOf, type Sort } from './find';
import type { Measure } from './tone';

/** What the person looks for, and how the result looks. */
export interface Search {
  text: string;
  /** The words and genres that the tracks must have. */
  tags: string[];
  /** The words and genres that the tracks must not have. */
  without: string[];
  /** Show only tracks that have no tag. */
  noTag: boolean;
  /** The tag pad is open. */
  pad: boolean;
  /** Show only the tracks of this artist, by any spelling of the name. */
  artist: string | null;
  /** Show only tracks without a place on the map. */
  unplaced: boolean;
  sort: Sort;
  /** The reference for the sort "Good next track". It stays the same while the person listens to the results. */
  after: TrackId | null;
  measure: Measure;
  /** The tags and genres to choose from are in view. */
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
  /** The number of tracks without a tag. */
  untagged: number;
  /** The tracks that match, in the order of the sort. While the pad is open, the list stays as it is until a filter changes. */
  found: Track[];
  /** The same tracks, for a fast test. */
  shown: ReadonlySet<TrackId>;
  /** How well each track follows the reference. Only for the sort "Good next track". */
  fits: Map<TrackId, Fit> | null;
  after: Track | null;
}

const ALL = { text: '', tags: [], without: [], noTag: false, artist: null, unplaced: false };
const START: Search = { ...ALL, pad: false, sort: 'name', after: null, measure: 'energy', filterOpen: false };
const KEY = 'musicky.explore';
const NEWS = 'musicky:search';
const saved = (): Search => ({ ...START, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });

/** Opens Explore with a new search, and nothing of the old filters. */
function show(wish: Partial<Search>) {
  localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...ALL, ...wish }));
  dispatchEvent(new Event(NEWS));
  goTo('explore');
}

/** All tracks of this artist. */
export const showArtist = (artist: string) => show({ artist });

/** The tracks that wait for a tag, with the pad open. */
export function showUntagged() {
  startSoundOnOpen();
  show({ noTag: true, pad: true });
}

/** The search stays the same after a different step and after a restart. Filters for things that are gone have no effect. `showAll` keeps the text when it finds something. */
export function useSearch() {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const scope = useStore((s) => s.session.state.scope);
  const set = useStore((s) => s.session.state.set);
  const [wanted, setWanted] = useState(saved);
  const change = useCallback((part: Partial<Search>) => setWanted((old) => ({ ...old, ...part })), []);
  useEffect(() => localStorage.setItem(KEY, JSON.stringify(wanted)), [wanted]);
  useEffect(() => {
    const read = () => setWanted(saved());
    addEventListener(NEWS, read);
    return () => removeEventListener(NEWS, read);
  }, []);

  const songs = useMemo(() => {
    const keep = new Set(set.map((item) => item.id));
    const inFolders = withoutCopies(tracks.filter((t) => inScope(t, { scope })), keep);
    return { inFolders, everywhere: scope.length ? withoutCopies(tracks, keep) : inFolders };
  }, [tracks, scope, set]);
  const { inFolders } = songs;
  const allTags = useMemo(() => tagsOf(inFolders), [inFolders]);
  const genres = useMemo(() => genresOf(inFolders), [inFolders]);
  const unplacedCount = useMemo(() => inFolders.filter((t) => t.x == null).length, [inFolders]);

  const { sort } = wanted;
  const unplaced = wanted.unplaced && unplacedCount > 0;
  const untagged = useMemo(() => inFolders.filter((t) => !t.tags.length).length, [inFolders]);
  const known = useMemo(() => new Set([...allTags, ...genres].map((t) => t.tag)), [allTags, genres]);
  const tags = useMemo(() => wanted.tags.filter((tag) => known.has(tag)), [wanted.tags, known]);
  const without = useMemo(() => wanted.without.filter((tag) => known.has(tag)), [wanted.without, known]);
  const { noTag } = wanted;
  const pad = usePad();
  const after = byId.get(wanted.after ?? '') ?? null;
  const artists = useArtists();
  const artist = (wanted.artist && artists.find(wanted.artist)) || null;

  const setTracks = useMemo(() => set.flatMap((item) => byId.get(item.id) ?? []), [set, byId]);
  const sorted = useMemo(() => sortTracks(inFolders, sort, after, setTracks), [inFolders, sort, after, setTracks]);
  // The text field shows each key at once. The result follows when the browser has time.
  const text = useDeferredValue(wanted.text);
  const matching = useMemo(() => {
    const matches = matcher(text);
    const ofArtist = artist && new Set(artist.songs.map((song) => song.track.id));
    return sorted.tracks.filter(
      (t) => (!ofArtist || ofArtist.has(t.id)) && (!unplaced || t.x == null) && (!noTag || !t.tags.length) && matchesWords(t, { words: tags, without }, pad) && matches(t),
    );
  }, [sorted, text, tags, without, noTag, pad, artist, unplaced]);

  // While the person gives tags, no track goes away or jumps: the list is new only when they change what they look for.
  const asked = JSON.stringify([text, tags, without, noTag, artist?.name, unplaced, sort, scope, after?.id]);
  const [held, setHeld] = useState<{ asked: string; ids: TrackId[] } | null>(null);
  if (wanted.pad && held?.asked !== asked) setHeld({ asked, ids: matching.map((t) => t.id) });
  if (!wanted.pad && held) setHeld(null);
  const found = useMemo(() => (held ? held.ids.flatMap((id) => byId.get(id) ?? []) : matching), [held, matching, byId]);
  const shown = useMemo(() => new Set(found.map((t) => t.id)), [found]);

  const hidden = useMemo(() => songs.everywhere.filter(matcher(text)).length - found.length, [songs, text, found]);

  const search: Search = { ...wanted, artist: artist?.name ?? null, unplaced, tags, without };
  const result: Result = { inFolders, folders: scope, hidden, tags: allTags, genres, unplaced: unplacedCount, untagged, found, shown, fits: sorted.fits, after };
  const showAll = () => {
    change({ ...ALL, text: hidden ? wanted.text : '' });
    if (scope.length) act({ type: 'scope', folders: [] });
  };
  return { search, result, change, showAll };
}
