import { useEffect, useSyncExternalStore } from 'react';
import type { Said } from '../core/said';
import type { Track, TrackId } from '../core/types';
import { api } from './api';
import { textOf } from './words';

/**
 * The full waveform needs an analysis of the stems, and an analysis starts only when the person wants it:
 * with a press for one track, or one time for all tracks that they open. Collect makes it for the whole library.
 */
type Wish = { is: 'open' } | { is: 'making' } | { is: 'failed'; problem: string };

const OPEN: Wish = { is: 'open' };
const ALWAYS = 'musicky.waves.always';

let wishes: ReadonlyMap<TrackId, Wish> = new Map();
let always = localStorage.getItem(ALWAYS) === 'yes';
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function put(id: TrackId, wish: Wish) {
  wishes = new Map(wishes).set(id, wish);
  listeners.forEach((listener) => listener());
}

function make(id: TrackId) {
  if (wishes.get(id)?.is === 'making') return;
  put(id, { is: 'making' });
  api.makeWave(id).catch((error: Error) => put(id, { is: 'failed', problem: error.message }));
}

addEventListener('musicky:wave', (event) => {
  const { id, problem } = (event as CustomEvent<{ id: TrackId; problem?: Said | string }>).detail;
  put(id, problem ? { is: 'failed', problem: textOf(problem) } : OPEN);
});

/** The news about a waveform can get lost with the connection. Then the person can ask again. */
addEventListener('musicky:connected', () => wishes.forEach((wish, id) => wish.is === 'making' && put(id, OPEN)));

export interface WaveWish {
  wish: Wish;
  make(): void;
  always: boolean;
  setAlways(on: boolean): void;
}

/** Null when the track has its full waveform, or no file to make it from. */
export function useWaveWish({ id, wave, missing }: Track): WaveWish | null {
  const wish = useSyncExternalStore(subscribe, () => wishes.get(id) ?? OPEN);
  const isAlways = useSyncExternalStore(subscribe, () => always);
  const isOpen = !wave && !missing;
  useEffect(() => {
    if (isOpen && isAlways && wish.is === 'open') make(id);
  }, [id, isOpen, isAlways, wish]);
  if (!isOpen) return null;
  return {
    wish,
    make: () => make(id),
    always: isAlways,
    setAlways(on) {
      always = on;
      localStorage.setItem(ALWAYS, on ? 'yes' : 'no');
      listeners.forEach((listener) => listener());
    },
  };
}
