import { useSyncExternalStore } from 'react';
import type { TrackId } from '../../core/types';

/** What is open in the deck. The keys of an open part go before the usual keys. */
export type Open =
  | { is: 'closed' }
  /** The person chose this section of the track `of`: it has a frame, and its menu is open. The number counts from 0. */
  | { is: 'section'; section: number; of: TrackId }
  /** The beat grid. The beats that the person sees click while the track plays, or the ones of VirtualDJ, or none. */
  | { is: 'grid'; clicks: Clicks }
  /** Who says something about the sections and the beat grid, and who counts first. */
  | { is: 'sources' };

export type Clicks = 'shown' | 'virtualdj' | 'off';

/** What the person holds. The picture shows it at once. The drop makes it one step with undo. */
export type Held =
  /** The start of a section, now at this bar. */
  | { is: 'border'; section: number; bar: number }
  /** All beats, moved by this number of seconds. */
  | { is: 'beats'; seconds: number }
  /** The playhead, now at this second. */
  | { is: 'playhead'; at: number };

export type Editing = Open | (Held & { then: Open });

export type EditingEvent =
  | { type: 'open'; what: Open }
  /** The first event of a drag and each step of it. */
  | { type: 'hold'; what: Held }
  | { type: 'drop' | 'cancel' };

const CLOSED: Open = { is: 'closed' };

/** The open part, also while the person holds something. */
export const openOf = (state: Editing): Open => ('then' in state ? state.then : state);

const samePlace = (a: Editing, b: Held) => Object.entries(b).every(([key, value]) => (a as unknown as Record<string, unknown>)[key] === value);

/** Pure. An event that changes nothing gives back the same state. */
export function next(state: Editing, event: EditingEvent): Editing {
  switch (event.type) {
    case 'open':
      return 'then' in state ? state : event.what;
    case 'hold':
      return samePlace(state, event.what) ? state : { ...event.what, then: openOf(state) };
    case 'drop':
    case 'cancel': {
      if (!('then' in state)) return state;
      // The frame goes to the section that the person moved.
      return event.type === 'drop' && state.is === 'border' && state.then.is === 'section' ? { ...state.then, section: state.section } : state.then;
    }
  }
}

let state: Editing = CLOSED;
const listeners = new Set<() => void>();

/** What the person does in the deck now. A drag changes it with each step, so a view that renders with React uses `useOpen`. */
export const editing = {
  now: () => state,
  send(event: EditingEvent) {
    const before = state;
    state = next(before, event);
    if (state !== before) listeners.forEach((listener) => listener());
  },
  open: (what: Open) => editing.send({ type: 'open', what }),
  close: () => editing.send({ type: 'open', what: CLOSED }),
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

export const useOpen = () => useSyncExternalStore(editing.subscribe, () => openOf(state));
