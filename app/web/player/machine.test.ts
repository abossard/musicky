import { expect, it } from 'vitest';
import { next, SILENCE, type Event, type State } from './machine';

const silent: State = { is: 'silent', id: 'a', mode: 'track', at: 5, turn: 3 };
const loading: State = { is: 'loading', id: 'a', mode: 'track', at: 5, turn: 3 };
const playing: State = { ...loading, is: 'playing' };
const play: Event = { type: 'play', id: 'b', mode: 'clip', at: 7 };
const started = { is: 'loading', id: 'b', mode: 'clip', at: 7, turn: 4 };

it.each<[string, State, Event, Partial<State>]>([
  ['the first sound', SILENCE, play, { ...started, turn: 1 } as State],
  ['a new sound during a sound', playing, play, started as State],
  ['a new sound while the one before loads', loading, play, started as State],
  ['the sound starts', loading, { type: 'heard', turn: 3 }, { is: 'playing', id: 'a', turn: 3 }],
  ['the sound waits for the file', playing, { type: 'waits', turn: 3 }, { is: 'loading' }],
  ['the next track of a mix', playing, { type: 'follows', turn: 3, id: 'b' }, { is: 'playing', id: 'b', turn: 3 }],
  ['stop', playing, { type: 'stop', at: 9 }, { is: 'silent', id: 'a', at: 9 }],
  ['stop before the sound starts', loading, { type: 'stop', at: 5 }, { is: 'silent', at: 5 }],
  ['the end', playing, { type: 'ended', turn: 3, at: 0 }, { is: 'silent', id: 'a', at: 0 }],
  ['a new place in silence', silent, { type: 'moveTo', id: 'b', at: 1 }, { is: 'silent', id: 'b', mode: 'track', at: 1, turn: 3 }],
])('%s', (_, state, event, wanted) => expect(next(state, event)).toMatchObject(wanted));

it.each<[string, State, Event]>([
  ['a late start of an earlier sound', loading, { type: 'heard', turn: 2 }],
  ['a late end of an earlier sound', playing, { type: 'ended', turn: 2, at: 0 }],
  ['a start after the stop', silent, { type: 'heard', turn: 3 }],
  ['a next track after the stop', silent, { type: 'follows', turn: 3, id: 'b' }],
  ['stop in silence', silent, { type: 'stop', at: 9 }],
  ['a new place during a sound', playing, { type: 'moveTo', id: 'b', at: 1 }],
])('%s changes nothing', (_, state, event) => expect(next(state, event)).toBe(state));
