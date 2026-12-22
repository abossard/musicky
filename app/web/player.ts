import { useSyncExternalStore } from 'react';
import type { Track, TrackId } from '../core/types';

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
  /** Load a track silently, so that a later `play` starts at once. */
  prepare(track: Track): void;
  /** Play from a second. Without it, play from 4 bars before the highlight. */
  play(track: Track, from?: number): void;
  toggle(track: Track): void;
  stop(): void;
  /** Play the drop of each track for some bars, on the beat, with short crossfades. */
  playDrops(tracks: Track[], onTrack: (track: Track) => void): void;
  /** Play how `from` goes into `to`: matched tempo, aligned bars, crossfade. */
  playTransition(from: Track, to: Track): void;
  /** Play an exact excerpt from a URL. `onEnd` runs when it reaches its end. */
  playClip(id: TrackId, url: string, start: number, onEnd?: () => void): void;
}

const implementation = null as unknown as Player;
export const player: Player = implementation;
export const usePlaying = () => useSyncExternalStore(player.subscribe, player.state);
