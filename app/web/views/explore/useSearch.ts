import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { inScope } from '../../../core/session';
import { withoutCopies } from '../../../core/songs';
import { matchesWords, offeredWords, type WordOffer } from '../../../core/tags';
import type { Track, TrackId } from '../../../core/types';
import { useArtists } from '../../artist/useArtists';
import { act, goTo, useStore } from '../../store';
import { usePad } from '../../toggleTag';
import { startSoundOnOpen } from './padStart';
import { genresOf, matcher, soundsLike, sortTracks, tagsOf, type Sort, type Sorted } from './find';
import { useSounds } from './sounds';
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
  /** The reference for the order "What fits". It stays the same while the person listens to the results. */
  after: TrackId | null;
  /** The start songs for the order "Sounds like". */
  like: TrackId[];
  /** The start songs are the songs with this word. */
  likeWord: string | null;
  /** The list shows only the songs with this word of VirtualDJ as an offer. */
  offer: string | null;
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
  /** Why each track is at its place. Only for the two near lists. */
  why: Sorted['why'];
  /** The start songs of the near list. */
  starts: Track[];
  /** The order "Sounds like": the sounds come, or Musicky did not measure a start song. */
  sound: 'ready' | 'loading' | 'failed' | 'unmeasured';
  loadAgain(): void;
  /** What the person asked for. The same words here give the same list. */
  asked: string;
  /** The words of VirtualDJ that wait for an answer. */
  offers: WordOffer[];
  /** Some songs have stars, or a number of plays. */
  stars: boolean;
  plays: boolean;
}

const ALL = { text: '', tags: [], without: [], noTag: false, artist: null, unplaced: false, offer: null };
const START: Search = { ...ALL, pad: false, sort: 'name', after: null, like: [], likeWord: null, measure: 'energy', filterOpen: false };
const KEY = 'musicky.explore';
const NEWS = 'musicky:search';
const saved = (): Search => ({ ...START, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });

/** Opens Explore with a new search, and nothing of the old filters. */
export function show(wish: Partial<Search>) {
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

  const stars = useMemo(() => inFolders.some((t) => t.virtualDj?.stars), [inFolders]);
  const plays = useMemo(() => inFolders.some((t) => t.virtualDj?.plays), [inFolders]);
  const sort = (wanted.sort === 'stars' && !stars) || (wanted.sort === 'plays' && !plays) ? 'name' : wanted.sort;
  const answered = useStore((s) => s.person.answered);
  const offers = useMemo(() => offeredWords(inFolders, { answered }), [inFolders, answered]);
  const offer = offers.find((o) => o.word.toLowerCase() === wanted.offer?.toLowerCase()) ?? null;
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
  const { sounds, failed, loadAgain } = useSounds(sort === 'like');
  const likeStarts = useMemo(() => wanted.like.flatMap((id) => byId.get(id) ?? []), [wanted.like, byId]);
  const sound: Result['sound'] = sort !== 'like' || !likeStarts.length ? 'ready' : failed ? 'failed' : !sounds ? 'loading' : likeStarts.some((t) => sounds[t.id]) ? 'ready' : 'unmeasured';
  const sorted = useMemo(() => {
    if (sort !== 'like') return sortTracks(inFolders, sort, after, setTracks);
    if (!likeStarts.length) return { tracks: inFolders, why: null };
    return soundsLike(likeStarts, inFolders, sounds ?? {});
  }, [inFolders, sort, after, setTracks, likeStarts, sounds]);
  // The text field shows each key at once. The result follows when the browser has time.
  const text = useDeferredValue(wanted.text);
  const matching = useMemo(() => {
    const matches = matcher(text);
    const ofArtist = artist && new Set(artist.songs.map((song) => song.track.id));
    const ofOffer = offer && new Set(offer.songs.map((t) => t.id));
    return sorted.tracks.filter(
      (t) => (!ofArtist || ofArtist.has(t.id)) && (!ofOffer || ofOffer.has(t.id)) && (!unplaced || t.x == null) && (!noTag || !t.tags.length) && matchesWords(t, { words: tags, without }, pad) && matches(t),
    );
  }, [sorted, text, tags, without, noTag, pad, artist, unplaced, offer]);

  // While the person gives tags, no track goes away or jumps: the list is new only when they change what they look for.
  const asked = JSON.stringify([text, tags, without, noTag, artist?.name, unplaced, sort, scope, after?.id, wanted.offer && offer?.word, sort === 'like' && [wanted.like, !!sounds, sound]]);
  const [held, setHeld] = useState<{ asked: string; ids: TrackId[] } | null>(null);
  if (wanted.pad && held?.asked !== asked) setHeld({ asked, ids: matching.map((t) => t.id) });
  if (!wanted.pad && held) setHeld(null);
  const found = useMemo(() => (held ? held.ids.flatMap((id) => byId.get(id) ?? []) : matching), [held, matching, byId]);
  const shown = useMemo(() => new Set(found.map((t) => t.id)), [found]);

  const hidden = useMemo(() => songs.everywhere.filter(matcher(text)).length - found.length, [songs, text, found]);

  const search: Search = { ...wanted, sort, artist: artist?.name ?? null, unplaced, tags, without, offer: offer?.word ?? null };
  const starts = sort === 'like' ? likeStarts : sort === 'next' && after ? [after] : [];
  const result: Result = { inFolders, folders: scope, hidden, tags: allTags, genres, unplaced: unplacedCount, untagged, found, shown, why: sorted.why, starts, sound, loadAgain, asked, offers, stars, plays };
  const showAll = () => {
    change({ ...ALL, text: hidden ? wanted.text : '' });
    if (scope.length) act({ type: 'scope', folders: [] });
  };
  return { search, result, change, showAll };
}
