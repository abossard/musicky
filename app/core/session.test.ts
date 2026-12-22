import { describe as suite, expect, test } from 'vitest';
import { apply, compareSets, describe, EMPTY_SESSION, inScope, otherChanges, sessionGroups, sessionTracks } from './session';
import type { Action, SessionState, SetItem, SoundGroup, Track } from './types';

/** "a:starter b" is two set items. Without a phase, the phase is the one of the item before. */
function setOf(text: string): SetItem[] {
  let phase = 'starter';
  return text.split(' ').filter(Boolean).map((part) => {
    const [id, named] = part.split(':');
    phase = named ?? phase;
    return { id, phase };
  });
}

const start: SessionState = {
  ...EMPTY_SESSION,
  phases: ['starter', 'peak', 'release'],
  set: setOf('a:starter b c:peak d e:release'),
  tags: { a: ['vocal'] },
};
const freeze = <T>(value: T): T => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
freeze(start);
const after = (...actions: Action[]) => actions.reduce(apply, start);

suite('the set', () => {
  test.each<[string, Action, string]>([
    ['add at the end takes the last phase', { type: 'add', ids: ['x', 'y'] }, 'a:starter b c:peak d e:release x y'],
    ['add at a place takes the phase of the track before', { type: 'add', ids: ['x'], at: 1 }, 'a:starter x b c:peak d e:release'],
    ['add at the start', { type: 'add', ids: ['x'], at: 0 }, 'x:starter a b c:peak d e:release'],
    ['add to a phase', { type: 'add', ids: ['x'], phase: 'peak' }, 'a:starter b c:peak d x e:release'],
    ['add does not repeat a track', { type: 'add', ids: ['c', 'x', 'x'] }, 'a:starter b c:peak d e:release x'],
    ['add far behind the end', { type: 'add', ids: ['x'], at: 99 }, 'a:starter b c:peak d e:release x'],
    ['remove', { type: 'remove', ids: ['a', 'd', 'unknown'] }, 'b:starter c:peak e:release'],
    ['move one track down in its phase', { type: 'move', ids: ['a'], to: 1 }, 'b:starter a c:peak d e:release'],
    ['move one track to a different phase', { type: 'move', ids: ['a'], to: 2, phase: 'peak' }, 'b:starter c:peak a d e:release'],
    ['move separate tracks together, in their order', { type: 'move', ids: ['e', 'a'], to: 1, phase: 'starter' }, 'b:starter a e c:peak d'],
    ['move several tracks to the end', { type: 'move', ids: ['a', 'c'], to: 99, phase: 'release' }, 'b:starter d:peak e:release a c'],
    ['move several tracks without a phase stays in the phases', { type: 'move', ids: ['a', 'c'], to: 99 }, 'b:starter a d:peak c e:release'],
    ['phase', { type: 'phase', ids: ['a', 'e'], phase: 'peak' }, 'b:starter a:peak c d e'],
    ['replace the set', { type: 'replaceSet', set: setOf('x:peak a:starter') }, 'a:starter x:peak'],
    ['rename a phase', { type: 'renamePhase', from: 'peak', to: 'climax' }, 'a:starter b c:climax d e:release'],
    ['remove a phase', { type: 'removePhase', name: 'peak' }, 'a:starter b c d e:release'],
    ['remove the first phase', { type: 'removePhase', name: 'starter' }, 'a:peak b c d e:release'],
    ['move a phase with its tracks', { type: 'movePhase', name: 'release', to: 0 }, 'e:release a:starter b c:peak d'],
  ])('%s', (_, action, expected) => expect(after(action).set).toEqual(setOf(expected)));
});

test.each<[string, Action, string[]]>([
  ['at the end', { type: 'addPhase', name: 'encore' }, ['starter', 'peak', 'release', 'encore']],
  ['at a place', { type: 'addPhase', name: 'warm', at: 1 }, ['starter', 'warm', 'peak', 'release']],
  ['renamed in place', { type: 'renamePhase', from: 'peak', to: 'climax' }, ['starter', 'climax', 'release']],
  ['moved down', { type: 'movePhase', name: 'starter', to: 1 }, ['peak', 'starter', 'release']],
  ['moved behind the end', { type: 'movePhase', name: 'starter', to: 9 }, ['peak', 'release', 'starter']],
  ['removed', { type: 'removePhase', name: 'peak' }, ['starter', 'release']],
])('phases: %s', (_, action, expected) => expect(after(action).phases).toEqual(expected));

test.each<[string, Action]>([
  ['a track that is in the set', { type: 'add', ids: ['a'] }],
  ['a track that is not in the set', { type: 'remove', ids: ['x'] }],
  ['a move to the same place', { type: 'move', ids: ['a', 'b'], to: 0 }],
  ['the phase that it has', { type: 'phase', ids: ['c', 'd'], phase: 'peak' }],
  ['a tag that it has', { type: 'tag', ids: ['a'], tag: 'vocal', on: true, before: {} }],
  ['a tag that it does not have', { type: 'tag', ids: ['b'], tag: 'vocal', on: false, before: { b: ['dark'] } }],
  ['a phase name that is in use', { type: 'renamePhase', from: 'peak', to: 'starter' }],
  ['a phase that is there', { type: 'addPhase', name: 'peak' }],
  ['an unknown phase', { type: 'movePhase', name: 'nothing', to: 0 }],
  ['the same targets', { type: 'targets', targets: { ...start.targets } }],
  ['a snapshot of the present state', { type: 'restore', state: structuredClone(start), name: 'now' }],
])('no change and no undo step for %s', (_, action) => expect(apply(start, action)).toBe(start));

test('the last phase cannot be removed', () => {
  const { phases, set } = after({ type: 'removePhase', name: 'peak' }, { type: 'removePhase', name: 'release' }, { type: 'removePhase', name: 'starter' });
  expect(phases).toEqual(['starter']);
  expect(set).toHaveLength(5);
});

test('tags start from the tags of the library and keep them', () => {
  const on: Action = { type: 'tag', ids: ['a', 'b'], tag: 'dark', on: true, before: { a: ['old'], b: ['warm'] } };
  expect(after(on).tags).toEqual({ a: ['vocal', 'dark'], b: ['warm', 'dark'] });
  expect(after(on, { ...on, on: false, tag: 'warm' }).tags).toEqual({ a: ['vocal', 'dark'], b: ['dark'] });
});

test('scope limits the tracks to the chosen folders', () => {
  const track = { folder: 'new' } as Track;
  expect(inScope(track, start)).toBe(true);
  expect(inScope(track, after({ type: 'scope', folders: ['old'] }))).toBe(false);
  expect(inScope(track, after({ type: 'scope', folders: ['old', 'new'] }))).toBe(true);
});

test('a restore gives back all parts of the state', () => {
  const now = after({ type: 'remove', ids: ['a'] }, { type: 'scope', folders: ['new'] }, { type: 'renameGroup', group: 1, name: 'Warm' });
  expect(apply(now, { type: 'restore', state: start, name: 'first' })).toEqual(start);
});

suite('sound groups', () => {
  const tracks = [['a', 1], ['b', 1], ['c', 2], ['d', null]].map(([id, group]) => ({ id, group, tags: [] }) as unknown as Track);
  const groups: SoundGroup[] = [{ id: 1, name: 'Dark', words: [] }, { id: 2, name: 'Bright', words: [] }];
  const split: Action = { type: 'splitGroup', into: 9, ids: ['b'], name: 'Vocal' };

  test.each<[string, Action[], Record<string, string[]>]>([
    ['as the analysis made them', [], { Dark: ['a', 'b'], Bright: ['c'] }],
    ['renamed', [{ type: 'renameGroup', group: 2, name: 'Sunny' }], { Dark: ['a', 'b'], Sunny: ['c'] }],
    ['merged', [{ type: 'mergeGroup', from: 2, into: 1 }], { Dark: ['a', 'b', 'c'] }],
    ['split', [split], { Dark: ['a'], Bright: ['c'], Vocal: ['b'] }],
    ['split, then merged back', [split, { type: 'mergeGroup', from: 9, into: 1 }], { Dark: ['a', 'b'], Bright: ['c'] }],
    ['split, then merged into the new group', [split, { type: 'mergeGroup', from: 1, into: 9 }], { Bright: ['c'], Vocal: ['a', 'b'] }],
    ['split, merged, and split again with the same number', [split, { type: 'mergeGroup', from: 9, into: 1 }, { ...split, ids: ['a'], name: 'Deep' }], { Dark: ['b'], Bright: ['c'], Deep: ['a'] }],
  ])('%s', (_, actions, expected) => {
    const state = after(...actions);
    show(state, tracks, expected);
  });

  test.each<[string, Action[], Record<string, string[]>]>([
    ['a renamed group', [{ type: 'renameGroup', group: 1, name: 'Deep' }], { Deep: ['a', 'b', 'x'], Bright: ['c', 'y'] }],
    ['a merged group', [{ type: 'mergeGroup', from: 2, into: 1 }], { Dark: ['a', 'b', 'c', 'x', 'y'] }],
    ['a group that merged two times', [{ type: 'mergeGroup', from: 2, into: 1 }, split, { type: 'mergeGroup', from: 1, into: 9 }], { Vocal: ['a', 'b', 'c', 'x', 'y'] }],
    ['a split group', [split], { Dark: ['a', 'x'], Vocal: ['b'], Bright: ['c', 'y'] }],
  ])('%s keeps its meaning when a new map places more music', (_, actions, expected) => {
    const later = [['x', 1], ['y', 2]].map(([id, group]) => ({ id, group, tags: [] }) as unknown as Track);
    show(after(...actions), [...tracks, ...later], expected);
  });

  function show(state: SessionState, tracks: Track[], expected: Record<string, string[]>) {
    const shown = sessionTracks(tracks, state);
    const byName = sessionGroups(groups, state, shown).map((g) => [g.name, shown.filter((t) => t.group === g.id).map((t) => t.id)]);
    expect(Object.fromEntries(byName)).toEqual(expected);
    expect(byName).toHaveLength(Object.keys(expected).length);
  }
});

test.each<[string, string, string, Partial<ReturnType<typeof compareSets>>]>([
  ['the same set', 'a b c', 'a b c', {}],
  ['a first set', '', 'a b', { added: ['a', 'b'] }],
  ['added and removed', 'a b c', 'a x c', { added: ['x'], removed: ['b'] }],
  ['one track from the start to the end', 'a b c d', 'b c d a', { moved: ['a'] }],
  ['one track from the end to the start', 'a b c d', 'd a b c', { moved: ['d'] }],
  ['a removed track does not move the others', 'a b c d', 'b c d', { removed: ['a'] }],
  ['moved into a different phase', 'a b:peak c d', 'b:peak c d a:release', { moved: ['a'], phaseChanged: ['a'] }],
])('compare: %s', (_, before, now, expected) =>
  expect(compareSets(setOf(before), setOf(now))).toEqual({ added: [], removed: [], moved: [], phaseChanged: [], ...expected }),
);

test('the comparison names the parts that are not in the set', () => {
  expect(otherChanges(start, start)).toEqual([]);
  const now = after(
    { type: 'scope', folders: ['new'] },
    { type: 'tag', ids: ['a', 'b'], tag: 'dark', on: true, before: {} },
    { type: 'renameGroup', group: 1, name: 'Warm' },
    { type: 'addPhase', name: 'encore' },
    { type: 'remove', ids: ['a'] },
  );
  expect(otherChanges(start, now)).toEqual(['the folders', 'the list of phases', 'the tags of 2 tracks', 'the sound groups']);
});

test.each<[Action, string]>([
  [{ type: 'add', ids: ['x'] }, 'add 1 track'],
  [{ type: 'move', ids: ['a', 'b'], to: 0 }, 'move 2 tracks'],
  [{ type: 'replaceSet', set: [] }, 'clear the set'],
  [{ type: 'restore', state: start, name: 'First idea' }, 'return to First idea'],
])('describe %#', (action, expected) => expect(describe(action)).toBe(expected));
