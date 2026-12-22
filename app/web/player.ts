import { useSyncExternalStore } from 'react';
import type { Track, TrackId } from '../core/types';
import { ApiError } from './api';
import { playFile, prepareFile } from './player/files';
import { dropParts, playClip, playMix, transition } from './player/mix';
import type { Sound, SoundEvents } from './player/output';
import { dropPart, startOf, transitionParts } from './player/plan';
import { notify } from './notice';

/** What the person hears now. */
export interface Playing {
  id: TrackId | null;
  /** 'track': one track. 'drops': the drops of many tracks, one after the other. 'transition': the end of one track into the next. 'clip': an exact excerpt. */
  mode: 'track' | 'drops' | 'transition' | 'clip';
  playing: boolean;
  loading: boolean;
}

/**
 * The one sound output of the app. Starting a sound always stops the sound before it.
 * `time()` is exact enough to move a playhead on each frame. It is not part of the state, so nothing renders again.
 */
export interface Player {
  state(): Playing;
  subscribe(listener: () => void): () => void;
  time(): number;
  /** Load a track silently, so that a later `play` starts at once. With `into`, so that a later `playTransition` starts at once. */
  prepare(track: Track, into?: Track): void;
  /** Play from a second. Without it, play from 4 bars before the highlight. */
  play(track: Track, from?: number): void;
  /** Stop the track, or play it from the place where it stopped. */
  toggle(track: Track): void;
  /** Go to a second. A silent track stays silent and starts there the next time. */
  seek(track: Track, to: number): void;
  stop(): void;
  /** Play the drop of each track for some bars, on the beat, with short crossfades. */
  playDrops(tracks: Track[], onTrack: (track: Track) => void): void;
  /** While the drops play: go on with this track, or one track forward or back. */
  skipTo(goal: Track | 1 | -1): void;
  /** Play how `from` goes into `to`: matched tempo, aligned bars, crossfade. */
  playTransition(from: Track, to: Track): void;
  /** Play an exact excerpt from a URL. `onEnd` runs when it reaches its end. */
  playClip(id: TrackId, url: string, start: number, onEnd?: () => void): void;
}

/** The pointer rests this long on a track before its file loads, in milliseconds. */
const HOVER = 30;
let prepareTimer = 0;

/** The sound now, and the place where the last sound stopped. */
let sound: Sound | null = null;
let rest = 0;
let state: Playing = { id: null, mode: 'track', playing: false, loading: false };

const listeners = new Set<() => void>();
function show(change: Partial<Playing>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

const time = () => sound?.time() ?? rest;

/** The sound before goes on until the new one starts, but not longer than this. So a jump in a track has no gap. */
const PATIENCE = 90;

interface Wishes {
  onTrack?: (track: Track) => void;
  onEnd?: () => void;
}

function begin(first: Pick<Playing, 'id' | 'mode'>, at: number, make: (events: SoundEvents) => Sound, { onTrack, onEnd }: Wishes = {}) {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    notify('The browser allows sound after your first click.');
    return;
  }
  clearTimeout(prepareTimer);
  let before = sound;
  const leave = () => {
    before?.stop();
    before = null;
  };
  const isNow = () => sound === mine;
  const mine = make({
    playing() {
      leave();
      if (isNow()) show({ loading: false });
    },
    follow(track) {
      if (!isNow()) return;
      show({ id: track.id });
      onTrack?.(track);
    },
    waiting: () => isNow() && show({ loading: true }),
    ended() {
      if (!isNow()) return;
      finish();
      onEnd?.();
    },
    failed(error) {
      if (!isNow()) return;
      finish();
      console.error(error);
      notify(error instanceof ApiError ? error.message : 'Musicky cannot play this sound. Make sure that the file is at its place.', true);
    },
  });
  if (state.loading) leave();
  else setTimeout(leave, PATIENCE);
  sound = mine;
  rest = at;
  show({ ...first, playing: true, loading: true });
}

function finish() {
  rest = time();
  sound?.stop();
  sound = null;
  show({ playing: false, loading: false });
}

const isPlayable = (track: Track) => {
  if (track.missing) notify(`Musicky cannot find the file of "${track.title}".`, true);
  return !track.missing;
};

/** The tracks whose drops play, in their order. */
let drops: { tracks: Track[]; onTrack: (track: Track) => void } = { tracks: [], onTrack: () => {} };

function dropsFrom(place: number) {
  const tracks = drops.tracks.slice(place);
  if (!tracks.length) return player.stop();
  const first = dropPart(tracks[0], null);
  begin({ id: first.track.id, mode: 'drops' }, first.from, (events) => playMix(first, dropParts(tracks), events), { onTrack: drops.onTrack });
  drops.onTrack(first.track);
}

export const player: Player = {
  state: () => state,
  subscribe(listener) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  time,
  prepare(track, into) {
    clearTimeout(prepareTimer);
    const isLast = state.id === track.id;
    if (track.missing || (isLast && state.playing)) return;
    const start = () => (into ? transitionParts(track, into)[0].from : isLast ? rest : startOf(track));
    prepareTimer = window.setTimeout(() => prepareFile(track.id, start()), HOVER);
  },
  play(track, from = startOf(track)) {
    if (!isPlayable(track)) return;
    begin({ id: track.id, mode: 'track' }, from, (events) => playFile(track.id, from, events), { onEnd: () => void (rest = startOf(track)) });
  },
  toggle(track) {
    if (state.id !== track.id) player.play(track);
    else if (state.playing) player.stop();
    else player.play(track, rest);
  },
  seek(track, to) {
    if (state.playing) return player.play(track, to);
    rest = to;
    if (!track.missing) prepareFile(track.id, to);
    show({ id: track.id, mode: 'track' });
  },
  stop() {
    if (sound) finish();
  },
  playDrops(tracks, onTrack) {
    drops = { tracks: tracks.filter((track) => !track.missing), onTrack };
    if (drops.tracks.length) dropsFrom(0);
    else notify('There is no track to play.');
  },
  skipTo(goal) {
    const now = drops.tracks.findIndex((track) => track.id === state.id);
    if (typeof goal === 'number') return dropsFrom(Math.max(0, now + goal));
    if (!drops.tracks.includes(goal)) drops.tracks = drops.tracks.toSpliced(now + 1, 0, goal);
    dropsFrom(drops.tracks.indexOf(goal));
  },
  playTransition(from, to) {
    if (!isPlayable(from) || !isPlayable(to)) return;
    const [first] = transitionParts(from, to);
    begin({ id: from.id, mode: 'transition' }, first.from, (events) => playMix(first, transition(from, to), events));
  },
  playClip(id, url, start, onEnd) {
    begin({ id, mode: 'clip' }, start, (events) => playClip(url, start, events), { onEnd });
  },
};

export const usePlaying = () => useSyncExternalStore(player.subscribe, player.state);
