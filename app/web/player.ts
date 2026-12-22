import { useSyncExternalStore } from 'react';
import { barTime } from '../core/bars';
import type { Link } from '../core/graph';
import type { Grid, Track, TrackId } from '../core/types';
import { ApiError } from './api';
import { notify } from './notice';
import { createClicks } from './player/clicks';
import { playFile, prepareFile, type FileSound } from './player/files';
import { next, SILENCE, type Event, type Mode } from './player/machine';
import { playLive, type LiveEvents } from './player/live';
import { dropParts, playClip, playMix, transition } from './player/mix';
import type { Sound, SoundEvents } from './player/output';
import { dropPart, startOf, transitionParts } from './player/plan';

/** What the person hears now. */
export interface Playing {
  id: TrackId | null;
  mode: Mode;
  playing: boolean;
  /** The person waits for the sound. */
  loading: boolean;
}

export interface LiveWishes {
  way: LiveEvents['way'];
  onTrack(track: Track): void;
  onLost: LiveEvents['lost'];
  /** The last song played to its end, or there is an error. */
  onEnd(): void;
}

/**
 * The one sound output of the app. Starting a sound always stops the sound before it.
 * `time()` is exact enough to move a playhead on each frame. It is not part of the state, so nothing renders again.
 * It has many functions, because each one is a different thing to hear. `player/machine.ts` holds what can follow what.
 */
export interface Player {
  state(): Playing;
  subscribe(listener: () => void): () => void;
  time(): number;
  /** Load a track silently, so that a later `play` starts at once. With `into`, so that a later `playTransition` starts at once. */
  prepare(track: Track, into?: Track, link?: Link | null): void;
  /** Play from a second. Without it, play from 4 bars before the highlight. */
  play(track: Track, from?: number): void;
  /** Stop the track, or play it from the place where it stopped. */
  toggle(track: Track): void;
  /** Go to a second. A silent track stays silent and starts there the next time. */
  seek(track: Track, to: number): void;
  stop(): void;
  /** Click on the beats of this grid while a track plays, exactly on the music. Null: no clicks. */
  setClicks(grid: Grid | null): void;
  /** Play the drop of each track for some bars, on the beat, with short crossfades. */
  playDrops(tracks: Track[], onTrack: (track: Track) => void): void;
  /** While the drops play: go on with this track, or one track forward or back. */
  skipTo(goal: Track | 1 | -1): void;
  /** Play how `from` goes into `to`: matched tempo, aligned bars, crossfade. The link of the person says where. */
  playTransition(from: Track, to: Track, link?: Link | null): void;
  /** Play song after song from this bar on. Before each phrase, `way` says where the song goes. `onTrack` runs when the next song takes over. */
  playLive(track: Track, bar: number, live: LiveWishes): void;
  /** Play an exact excerpt from a URL. `onEnd` runs when it reaches its end. */
  playClip(id: TrackId, url: string, start: number, onEnd?: () => void): void;
}

let state = SILENCE;
let shown = show();
/** Null when it is silent. */
let sound: Sound | null = null;
const clicks = createClicks();
const listeners = new Set<() => void>();

function show(): Playing {
  const { id, mode, is } = state;
  return { id, mode, playing: is !== 'silent', loading: is === 'loading' };
}

/** The one way to change the state. The sound itself follows in `begin` and `finish`. */
function send(event: Event) {
  const before = state;
  state = next(before, event);
  if (state === before) return;
  shown = show();
  listeners.forEach((listener) => listener());
}

const time = () => sound?.time() ?? state.at;

/** The sound before goes on until the new one starts, but not longer than this. So a jump in a track has no gap. */
const PATIENCE = 90;
/** The pointer rests this long on a track before its file loads, in milliseconds. */
const HOVER = 30;
let prepareTimer = 0;

interface Wishes {
  onHeard?: () => void;
  onTrack?: (track: Track) => void;
  onEnd?: () => void;
  onFail?: () => void;
  /** The place for the next start, when the sound reached its end. */
  startsAgainAt?: number;
}

function begin(id: TrackId, mode: Mode, at: number, make: (events: SoundEvents) => Sound, { onHeard, onTrack, onEnd, onFail, startsAgainAt }: Wishes = {}) {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
    notify('The browser allows sound after your first click.');
    return;
  }
  clearTimeout(prepareTimer);
  clicks.follow(null);
  let last = sound;
  sound = null;
  const leave = () => {
    last?.stop();
    last = null;
  };
  if (state.is === 'loading') leave();
  else setTimeout(leave, PATIENCE);

  const turn = state.turn + 1;
  const isNow = () => state.turn === turn && state.is !== 'silent';
  const end = () => {
    const place = startsAgainAt ?? time();
    finish();
    send({ type: 'ended', turn, at: place });
  };
  send({ type: 'play', id, mode, at });
  sound = make({
    playing() {
      leave();
      send({ type: 'heard', turn });
      if (isNow()) onHeard?.();
    },
    waiting: () => send({ type: 'waits', turn }),
    follow(track) {
      send({ type: 'follows', turn, id: track.id });
      if (isNow()) onTrack?.(track);
    },
    ended() {
      if (!isNow()) return;
      end();
      onEnd?.();
    },
    failed(error) {
      if (!isNow()) return;
      end();
      onFail?.();
      console.error(error);
      notify(error instanceof ApiError ? error.message : 'Musicky cannot play this sound. Make sure that the file is at its place.', true);
    },
  });
}

function finish() {
  clicks.follow(null);
  sound?.stop();
  sound = null;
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
  begin(first.track.id, 'drops', first.from, (events) => playMix(first, dropParts(tracks), events), { onTrack: drops.onTrack });
  drops.onTrack(first.track);
}

export const player: Player = {
  state: () => shown,
  subscribe(listener) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  time,
  prepare(track, into, link) {
    clearTimeout(prepareTimer);
    const isLast = state.id === track.id;
    if (track.missing || (isLast && state.is !== 'silent')) return;
    const start = () => (into ? transitionParts(track, into, link)[0].from : isLast ? state.at : startOf(track));
    prepareTimer = window.setTimeout(() => prepareFile(track.id, start()), HOVER);
  },
  play(track, from = startOf(track)) {
    if (!isPlayable(track)) return;
    let file: FileSound;
    begin(track.id, 'track', from, (events) => (file = playFile(track.id, from, events)), {
      onHeard: () => clicks.follow({ id: track.id, sound: file }),
      startsAgainAt: startOf(track),
    });
  },
  toggle(track) {
    if (state.id !== track.id) player.play(track);
    else if (state.is !== 'silent') player.stop();
    else player.play(track, state.at);
  },
  seek(track, to) {
    if (state.is !== 'silent') return player.play(track, to);
    if (!track.missing) prepareFile(track.id, to);
    send({ type: 'moveTo', id: track.id, at: to });
  },
  stop() {
    const at = time();
    finish();
    send({ type: 'stop', at });
  },
  setClicks: clicks.set,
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
  playTransition(from, to, link) {
    if (!isPlayable(from) || !isPlayable(to)) return;
    const parts = transitionParts(from, to, link);
    begin(from.id, 'transition', parts[0].from, (events) => playMix(parts[0], transition(parts), events));
  },
  playLive(track, bar, { way, onTrack, onLost, onEnd }) {
    if (!isPlayable(track)) return;
    begin(track.id, 'live', barTime(track.grid, bar), (events) => playLive(track, bar, { ...events, way, lost: onLost }), { onTrack, onEnd, onFail: onEnd });
  },
  playClip(id, url, start, onEnd) {
    begin(id, 'clip', start, (events) => playClip(url, start, events), { onEnd });
  },
};

export const usePlaying = () => useSyncExternalStore(player.subscribe, player.state);
