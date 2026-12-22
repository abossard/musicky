import { useSyncExternalStore } from 'react';
import type { TrackId } from '../../../core/types';
import { getState, load, lookAt } from '../../store';
import type { Pair } from './steps';

/* What the person looks at in Build. The river, the list, the ways and the change all use this. The pair in focus is `change` in the store. There is one small function for each way to look somewhere else. */

export type Energy = 'calmer' | 'same' | 'more';

interface Work {
  /** The song in focus. Null: the last song of the route is the one that goes on. */
  song: TrackId | null;
  energy: Energy;
  /** The person goes through the changes that nobody heard yet. */
  tour: boolean;
  /** The person makes a route: its length and its energy line are open. */
  shaping: boolean;
}

let work: Work = { song: null, energy: 'same', tour: false, shaping: false };
const listeners = new Set<() => void>();

function update(change: Partial<Work>) {
  work = { ...work, ...change };
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useWork = <R>(select: (w: Work) => R): R => useSyncExternalStore(subscribe, () => select(work));
/** The same, for an action. */
export const workNow = () => work;

/** The person goes to this song, and it comes into the deck. Null: they look at all songs. */
export function goToSong(song: TrackId | null) {
  lookAt(null);
  update({ song, tour: false });
  if (song) load(song);
}

/** Only the focus moves. The caller knows what sounds, and what is in the deck. */
export function focusOn(song: TrackId | null) {
  if (song === work.song) return;
  if (getState().change) lookAt(null);
  update({ song, tour: false });
}

/** Put the change between two songs in focus. `tour` starts the way through all changes that nobody heard yet. */
export function goToChange(pair: Pair, song: TrackId | null = work.song, tour = work.tour) {
  update({ song, tour });
  lookAt(pair);
}

/** No pair is in focus, so the deck shows its track again. */
export function closeChange() {
  lookAt(null);
  update({ tour: false });
}

export const setEnergy = (energy: Energy) => update({ energy });

/** Open or close the wish for the route. The person looks at the full route then, not at one song. */
export function shape(shaping: boolean) {
  if (shaping) lookAt(null);
  update({ shaping, ...(shaping && { song: null, tour: false }) });
}
