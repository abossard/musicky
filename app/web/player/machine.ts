import type { TrackId } from '../../core/types';

/** 'track': one track. 'drops': the drops of many tracks, one after the other. 'transition': the end of one track into the next. 'clip': an exact excerpt. 'live': song after song along the route. */
export type Mode = 'track' | 'drops' | 'transition' | 'clip' | 'live';

interface Place {
  /** The track that the person hears. */
  id: TrackId;
  mode: Mode;
  /** The second where the sound starts, or where it starts the next time. */
  at: number;
  /** The number of the sound. A late message of an earlier sound has a different number, so it changes nothing. */
  turn: number;
}

/** The one sound of the app. 'loading': the person waits for it. */
export type State = ({ is: 'silent' } & Omit<Place, 'id'> & { id: TrackId | null }) | ({ is: 'loading' } & Place) | ({ is: 'playing' } & Place);

export type Event =
  /** From the person. `at` of 'stop' is the place of the sound now. */
  | ({ type: 'play' } & Omit<Place, 'turn'>)
  | { type: 'stop'; at: number }
  | { type: 'moveTo'; id: TrackId; at: number }
  /** From the sound with this number. */
  | { type: 'heard' | 'waits'; turn: number }
  | { type: 'follows'; turn: number; id: TrackId }
  | { type: 'ended'; turn: number; at: number };

export const SILENCE: State = { is: 'silent', id: null, mode: 'track', at: 0, turn: 0 };

/** Pure. An event that does not fit the state gives back the same state. */
export function next(state: State, event: Event): State {
  if ('turn' in event && (event.turn !== state.turn || state.is === 'silent')) return state;
  switch (event.type) {
    case 'play':
      return { is: 'loading', id: event.id, mode: event.mode, at: event.at, turn: state.turn + 1 };
    case 'moveTo':
      return state.is === 'silent' ? { ...state, id: event.id, mode: 'track', at: event.at } : state;
    case 'stop':
    case 'ended':
      return state.is === 'silent' ? state : { ...state, is: 'silent', at: event.at };
    case 'heard':
      return state.is === 'loading' ? { ...state, is: 'playing' } : state;
    case 'waits':
      return state.is === 'playing' ? { ...state, is: 'loading' } : state;
    case 'follows':
      return state.id === event.id ? state : ({ ...state, id: event.id } as State);
  }
}
