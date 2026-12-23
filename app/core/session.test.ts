import { describe as suite, expect, test } from 'vitest';
import { newLink } from './graph';
import { apply, compareSets, describe, EMPTY_SESSION, inScope, otherChanges, routeOf } from './session';
import { said, type Said } from './said';
import type { Action, SessionState, SetItem, Track } from './types';

/** "a:starter b*" is two set items, and b is aside. Without a phase, the phase is the one of the item before. */
function setOf(text: string): SetItem[] {
  let phase = 'starter';
  return text.split(' ').filter(Boolean).map((part) => {
    const [id, named] = part.replace('*', '').split(':');
    phase = named ?? phase;
    return { id, phase, ...(part.includes('*') && { aside: true as const }) };
  });
}

const start: SessionState = {
  ...EMPTY_SESSION,
  phases: ['starter', 'peak', 'release'],
  set: setOf('a:starter b c:peak d e:release'),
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

suite('the route', () => {
  const some = 'a:starter b* c:peak d* e:release';
  test.each<[string, string, Action, string]>([
    ['a new order: most songs keep their phase', 'a:starter b c:peak d e:release', { type: 'route', ids: ['a', 'c', 'b', 'e'] }, 'a:starter c:peak d* b e:release'],
    ['a song before the first one that keeps its phase', 'a:starter b c:peak d', { type: 'route', ids: ['c', 'a', 'b', 'd'] }, 'c:starter a b d:peak'],
    ['a new song takes the phase of the song before', 'a:starter b c:peak d e:release', { type: 'route', ids: ['a', 'b', 'c', 'x', 'd', 'e'] }, 'a:starter b c:peak x d e:release'],
    ['a new song at the end', 'a:starter', { type: 'route', ids: ['a', 'x'] }, 'a:starter x'],
    ['mostly new songs get equal parts', 'a:release', { type: 'route', ids: ['x', 'a', 'y'] }, 'x:starter a:peak y:release'],
    ['a song that is not named goes aside and keeps its place', 'a:starter b c:peak d e:release', { type: 'route', ids: ['a', 'c', 'e'] }, some],
    ['a song comes back from its place', some, { type: 'route', ids: ['a', 'b', 'c', 'e'] }, 'a:starter b c:peak d* e:release'],
    ['the first song goes aside', 'a:starter b', { type: 'route', ids: ['b'] }, 'a*:starter b'],
    ['no song', 'a:starter b', { type: 'route', ids: [] }, 'a*:starter b*'],
    ['aside', 'a:starter b c:peak', { type: 'aside', ids: ['b', 'c', 'unknown'], aside: true }, 'a:starter b* c*:peak'],
    ['back on the route', some, { type: 'aside', ids: ['b', 'd'], aside: false }, 'a:starter b c:peak d e:release'],
    ['add at a place on the route', some, { type: 'add', ids: ['x'], at: 2 }, 'a:starter b* c:peak d* x e:release'],
    ['add aside', some, { type: 'add', ids: ['x'], phase: 'peak', aside: true }, 'a:starter b* c:peak d* x* e:release'],
    ['move to a place on the route', some, { type: 'move', ids: ['e'], to: 1, phase: 'peak' }, 'a:starter b* e:peak c d*'],
    ['a move puts a song on the route', some, { type: 'move', ids: ['d'], to: 0, phase: 'starter' }, 'd:starter a b* c:peak e:release'],
    ['a move of a song that stays aside', some, { type: 'move', ids: ['d'], to: 0, phase: 'starter', aside: true }, 'd:starter* a b* c:peak e:release'],
    ['a move to the same place', some, { type: 'move', ids: ['c'], to: 1 }, some],
    ['two actions that are one step', some, { type: 'together', name: said('core_step_nothing'), actions: [{ type: 'add', ids: ['x'], at: 3 }, { type: 'aside', ids: ['e'], aside: true }] }, 'a:starter b* c:peak d* e*:release x'],
    ['a phase keeps a song aside', some, { type: 'phase', ids: ['b'], phase: 'peak' }, 'a:starter b*:peak c d* e:release'],
  ])('%s', (_, before, action, expected) => expect(apply({ ...start, set: setOf(before) }, action).set).toEqual(setOf(expected)));

  test('it is the songs that are not aside', () => expect(routeOf(setOf(some)).map((s) => s.id)).toEqual(['a', 'c', 'e']));
});

test('the wish for the route', () => {
  const wish = { minutes: 90, energy: [3, 9, 5] };
  expect(after({ type: 'wish', wish }).wish).toEqual(wish);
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
  ['the route that it has', { type: 'route', ids: ['a', 'b', 'c', 'd', 'e'] }],
  ['a song that is on the route', { type: 'aside', ids: ['a'], aside: false }],
  ['the same wish', { type: 'wish', wish: { ...start.wish } }],
  ['a tag, which is not in the session', { type: 'tag', ids: ['a'], tag: 'vocal', on: true, before: {} }],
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

test('scope limits the tracks to the chosen folders', () => {
  const track = { folder: 'new' } as Track;
  expect(inScope(track, start)).toBe(true);
  expect(inScope(track, after({ type: 'scope', folders: ['old'] }))).toBe(false);
  expect(inScope(track, after({ type: 'scope', folders: ['old', 'new'] }))).toBe(true);
});

test('a restore gives back all parts of the state', () => {
  const now = after({ type: 'remove', ids: ['a'] }, { type: 'scope', folders: ['new'] }, { type: 'aside', ids: ['b'], aside: true });
  expect(apply(now, { type: 'restore', state: start, name: 'first' })).toEqual(start);
});

test.each<[string, string, string, Partial<ReturnType<typeof compareSets>>]>([
  ['the same set', 'a b c', 'a b c', {}],
  ['a first set', '', 'a b', { added: ['a', 'b'] }],
  ['added and removed', 'a b c', 'a x c', { added: ['x'], removed: ['b'] }],
  ['one track from the start to the end', 'a b c d', 'b c d a', { moved: ['a'] }],
  ['one track from the end to the start', 'a b c d', 'd a b c', { moved: ['d'] }],
  ['a removed track does not move the others', 'a b c d', 'b c d', { removed: ['a'] }],
  ['aside', 'a b c*', 'a b* c', { asideChanged: ['b', 'c'] }],
  ['moved into a different phase', 'a b:peak c d', 'b:peak c d a:release', { moved: ['a'], phaseChanged: ['a'] }],
])('compare: %s', (_, before, now, expected) =>
  expect(compareSets(setOf(before), setOf(now))).toEqual({ added: [], removed: [], moved: [], phaseChanged: [], asideChanged: [], ...expected }),
);

test('the comparison names the parts that are not in the set', () => {
  expect(otherChanges(start, start)).toEqual([]);
  const now = after(
    { type: 'scope', folders: ['new'] },
    { type: 'wish', wish: { minutes: 90, energy: [3, 9] } },
    { type: 'addPhase', name: 'encore' },
    { type: 'remove', ids: ['a'] },
  );
  expect(otherChanges(start, now)).toEqual([said('core_changed_folders'), said('core_changed_phases'), said('core_changed_wish')]);
});

test.each<[Action, Said]>([
  [{ type: 'add', ids: ['x'] }, said('core_step_add_tracks', { count: 1 })],
  [{ type: 'move', ids: ['a', 'b'], to: 0 }, said('core_step_move_tracks', { count: 2 })],
  [{ type: 'replaceSet', set: [] }, said('core_step_clear_set')],
  [{ type: 'restore', state: start, name: 'First idea' }, said('core_step_restore_snapshot', { name: 'First idea' })],
  [{ type: 'edit', edits: { a: { sections: [{ label: 'intro', start: 0, end: 9 }] }, b: null } }, said('core_step_edit_tracks', { count: 2 })],
  [{ type: 'edit', edits: { a: null } }, said('core_step_restore_tracks', { count: 1 })],
  [{ type: 'link', link: newLink('a', 'b') }, said('core_step_link')],
])('describe %#', (action, expected) => expect(describe(action)).toEqual(expected));
