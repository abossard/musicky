import { useSyncExternalStore } from 'react';
import type { TrackId } from '../../../core/types';

/* The line with the frame in the list. It is here, so that a key reads it at once and only the parts that show it render again. */

let line: TrackId | null = null;
const listeners = new Set<() => void>();

export const lineStore = {
  get: () => line,
  set(id: TrackId | null) {
    if (id === line) return;
    line = id;
    listeners.forEach((listener) => listener());
  },
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useLine = () => useSyncExternalStore(subscribe, lineStore.get);
