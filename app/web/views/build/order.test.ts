import { describe, expect, it } from 'vitest';
import { apply, EMPTY_SESSION } from '../../../core/session';
import type { Action, SessionState, TrackId } from '../../../core/types';
import { afterRemoval, extend, only, step } from './choice';
import { moveOne, moveTo, moveToEnd, moveToPhase } from './order';
import { placeAt, type Block } from './useRowDrag';

/** "a b | c" is a and b in the first phase, and c in the second. */
const read = (text: string): SessionState => {
  const phases = text.split('|').map((_, i) => `phase ${i + 1}`);
  const set = text.split('|').flatMap((part, i) => part.split(' ').filter(Boolean).map((id) => ({ id, phase: phases[i] })));
  return { ...EMPTY_SESSION, phases, set };
};
const write = ({ phases, set }: SessionState) => phases.map((p) => set.filter((s) => s.phase === p).map((s) => s.id).join(' ')).join(' | ');
const ids = (text: string) => text.split(' ');

describe('move tracks in the set', () => {
  const up = (state: SessionState, chosen: TrackId[]) => moveOne(state, chosen, -1);
  const down = (state: SessionState, chosen: TrackId[]) => moveOne(state, chosen, 1);
  const phaseBefore = (state: SessionState, chosen: TrackId[]) => moveToPhase(state, chosen, -1);
  const phaseAfter = (state: SessionState, chosen: TrackId[]) => moveToPhase(state, chosen, 1);
  const before = (gap: number, phase: string) => (state: SessionState, chosen: TrackId[]) => moveTo(state, chosen, { gap, phase });
  const into = (phase: string) => (state: SessionState, chosen: TrackId[]) => moveToEnd(state, chosen, phase);

  it.each<[string, string, (state: SessionState, chosen: TrackId[]) => Action | null, string, string]>([
    ['one place up', 'a b c', up, 'c', 'a c b'],
    ['one place down', 'a b c', down, 'a', 'b a c'],
    ['several tracks together', 'a b c d', down, 'a b', 'c a b d'],
    ['tracks that are apart come together', 'a b c d e', up, 'c e', 'a c e b d'],
    ['over the edge of a phase, the order stays', 'a b | c', down, 'b', 'a | b c'],
    ['up into the phase before', 'a | b c', up, 'b', 'a b | c'],
    ['into an empty phase', 'a b |  | c', down, 'b', 'a | b | c'],
    ['to the nearest place of the phase after', 'a b | c d', phaseAfter, 'a', 'b | a c d'],
    ['to the nearest place of the phase before', 'a b | c d', phaseBefore, 'd', 'a b d | c'],
    ['with the mouse, between two tracks', 'a b | c d', before(3, 'phase 2'), 'a b', ' | c a b d'],
    ['with the mouse, to the end of a phase and not to the start of the next', 'a b | c d', before(2, 'phase 1'), 'd', 'a b d | c'],
    ['with the menu, to the end of a phase', 'a b | c d', into('phase 2'), 'a', 'b | c d a'],
  ])('%s', (_, start, move, chosen, end) => {
    const state = read(start);
    expect(write(apply(state, move(state, ids(chosen))!)).trim()).toBe(end.trim());
  });

  it.each([
    ['the first track up', up, 'a'],
    ['the last track down', down, 'd'],
    ['a drop at the same place', before(1, 'phase 1'), 'b'],
    ['the last phase', phaseAfter, 'c'],
  ])('%s makes no step in the history', (_, move, chosen) => {
    expect(move(read('a b | c d'), ids(chosen))).toBeNull();
  });
});

describe('the place of a drop', () => {
  // Two tracks in phase one, an empty phase two, one track in phase three. Each name of a phase is 40 high.
  const blocks: Block[] = [
    { phase: 'one', place: 0, top: 40, bottom: 100, empty: false },
    { phase: 'one', place: 1, top: 100, bottom: 160, empty: false },
    { phase: 'two', place: 2, top: 160, bottom: 200, empty: true },
    { phase: 'three', place: 2, top: 240, bottom: 300, empty: false },
  ];
  it.each([
    ['above the list', -50, 'one', 0, 40],
    ['upper half of a track', 110, 'one', 1, 100],
    ['lower half of a track', 150, 'one', 2, 160],
    ['name of an empty phase', 165, 'two', 2, 200],
    ['upper half of a name', 210, 'two', 2, 200],
    ['lower half of a name', 230, 'three', 2, 240],
    ['below the list', 900, 'three', 3, 300],
  ])('%s', (_, y, phase, gap, line) => {
    expect(placeAt(blocks, y)).toEqual({ phase, gap, line });
  });
});

describe('choose tracks', () => {
  const all = ids('a b c d e');
  it('extends and shrinks the choice from the same start', () => {
    const three = step(step(only('b'), all, 1, true), all, 1, true);
    expect([...three.chosen]).toEqual(['b', 'c', 'd']);
    expect([...step(three, all, -1, true).chosen]).toEqual(['b', 'c']);
    expect([...extend(three, all, 'a').chosen]).toEqual(['a', 'b']);
  });
  it.each([
    ['the next track', 'b c', 'd'],
    ['the last track that stays', 'd e', 'c'],
    ['nothing', 'a b c d e', null],
  ])('after a removal, the cursor goes to %s', (_, removed, next) => {
    expect(afterRemoval(all, new Set(ids(removed)))).toBe(next);
  });
});
