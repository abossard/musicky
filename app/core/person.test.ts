import { describe as suite, expect, test } from 'vitest';
import type { TrackEdit } from './edits';
import { newLink, type Link } from './graph';
import { changedParts, shownGroups, shownTrack } from './layers';
import { applyToPerson, difference, EMPTY_PERSON, replay, withPatch } from './person';
import type { Action, GroupId, Person, SoundGroup, Track } from './types';

const grid: TrackEdit = { grid: { source: 'virtualdj', bpm: 126, period: 60 / 126, firstDownbeat: 0.2 } };
const sections: TrackEdit = { sections: [{ label: 'intro', start: 0, end: 60 }, { label: 'drop', start: 60, end: 200 }] };
const link = (change: Partial<Link> = {}): Link => ({ ...newLink('a', 'b'), ...change });
const on = (tag: string, ...ids: string[]): Action => ({ type: 'tag', ids, tag, on: true, before: { a: ['old'] } });
const start = [on('vocal', 'a'), { type: 'edit', edits: { a: sections } }, { type: 'link', link: link() }] satisfies Action[];
const after = (...actions: Action[]) => actions.reduce(applyToPerson, start.reduce(applyToPerson, EMPTY_PERSON));

test.each<[string, Action[], Partial<Person>]>([
  ['a tag starts from the tags of the library', [], { tags: { a: ['old', 'vocal'] } }],
  ['a tag goes away', [{ type: 'tag', ids: ['a', 'b'], tag: 'old', on: false, before: {} }], { tags: { a: ['vocal'] } }],
  ['the picture of the file', [{ type: 'cover', ids: ['a', 'b'], from: 'file' }, { type: 'cover', ids: ['b'], from: 'artwork' }], { covers: { a: 'file' } }],
  ['the tags of the library come back', [{ type: 'resetTags', ids: ['a', 'b'] }], { tags: {} }],
  ['an edit of many tracks', [{ type: 'edit', edits: { b: grid, c: grid } }], { edits: { a: sections, b: grid, c: grid } }],
  ['an edit replaces the edit before', [{ type: 'edit', edits: { a: { ...grid, ...sections } } }], { edits: { a: { ...grid, ...sections } } }],
  ['the original comes back', [{ type: 'edit', edits: { a: null } }], { edits: {} }],
  ['an edit without content is no edit', [{ type: 'edit', edits: { a: {} } }], { edits: {} }],
  ['a new link', [{ type: 'link', link: newLink('b', 'a') }], { links: { 'a>b': link(), 'b>a': newLink('b', 'a') } }],
  ['a link replaces the link between the same songs', [{ type: 'link', link: link({ rating: 3, out: 200 }) }], { links: { 'a>b': link({ rating: 3, out: 200 }) } }],
  ['no link', [{ type: 'unlink', from: 'a', to: 'b' }], { links: {} }],
  ['two actions that are one step', [{ type: 'together', name: 'both', actions: [{ type: 'unlink', from: 'a', to: 'b' }, { type: 'link', link: newLink('b', 'c') }] }], { links: { 'b>c': newLink('b', 'c') } }],
])('%s', (_, actions, expected) => expect(after(...actions)).toMatchObject(expected));

test.each<[string, Action]>([
  ['a tag that it has', on('vocal', 'a')],
  ['the same edit', { type: 'edit', edits: { a: structuredClone(sections), b: null } }],
  ['the same link', { type: 'link', link: link() }],
  ['a link that is not there', { type: 'unlink', from: 'b', to: 'a' }],
  ['a link of a song to itself', { type: 'link', link: newLink('a', 'a') }],
  ['a change of the session', { type: 'add', ids: ['a'] }],
])('the same layer for %s', (_, action) => {
  const person = after();
  expect(applyToPerson(person, action)).toBe(person);
});

suite('one step', () => {
  const before = after();
  const step = (action: Action) => difference(before, applyToPerson(before, action))!;

  test('keeps only the touched entries', () => {
    expect(difference(before, structuredClone(before))).toBeNull();
    expect(step(on('dark', 'b'))).toEqual({ before: { tags: { b: null } }, after: { tags: { b: ['dark'] } } });
    expect(step({ type: 'unlink', from: 'a', to: 'b' })).toEqual({ before: { links: { 'a>b': link() } }, after: { links: { 'a>b': null } } });
  });

  /** The step gives tag "dark" to the tracks a and b, or changes the groups. Then the other actions come. Then undo. */
  const dark = on('dark', 'a', 'b');
  const rename: Action = { type: 'renameGroup', group: 1, name: 'Warm' };
  test.each<[string, Action, Action[], Partial<Person>, string | null]>([
    ['nothing came later', dark, [], { tags: { a: ['old', 'vocal'] } }, null],
    ['a different entry changed later', dark, [on('new', 'c')], { tags: { a: ['old', 'vocal'], c: ['new'] } }, null],
    ['one of the entries changed later', dark, [on('new', 'b')], { tags: { a: ['old', 'vocal'], b: ['dark', 'new'] } }, 'the tags of 1 track'],
    ['a different session already did the same', dark, [{ type: 'resetTags', ids: ['b'] }], { tags: { a: ['old', 'vocal'] } }, null],
    ['the edit changed later', { type: 'edit', edits: { a: grid } }, [{ type: 'edit', edits: { a: null } }], { edits: {} }, 'the edit of 1 track'],
    ['the link changed later', { type: 'link', link: link({ rating: 3 }) }, [{ type: 'link', link: link({ rating: 1 }) }], { links: { 'a>b': link({ rating: 1 }) } }, '1 link'],
    ['the groups changed later', rename, [{ type: 'renameGroup', group: 2, name: 'Cold' }], { groups: { names: { 1: 'Warm', 2: 'Cold' }, moves: {}, added: [] } }, 'the change of the sound groups'],
    ['a new name for a group', rename, [], { groups: { names: {}, moves: {}, added: [] } }, null],
  ])('undo when %s', (_, action, later, expected, stays) => {
    const change = step(action);
    const now = [action, ...later].reduce(applyToPerson, before);
    const undone = replay(now, change.after, change.before);
    const person = withPatch(now, undone.patch);
    expect(person).toEqual({ ...before, ...expected });
    expect(undone.stays).toBe(stays);
    // Redo brings back all that undo took.
    if (!stays) expect(withPatch(person, replay(person, change.before, change.after).patch)).toEqual(applyToPerson(person, action));
  });
});

suite('the tracks that the person sees', () => {
  const source = (id: string, group: GroupId | null = 1) => ({ id, group, tags: ['old'], bars: 40, loud: '5'.repeat(40), vocal: '7'.repeat(40), grid: { bpm: 120, period: 0.5, firstDownbeat: 0, confidence: 90 }, sections: [] }) as unknown as Track;
  const a = source('a');

  test.each<[string, Action[], ReturnType<typeof changedParts>]>([
    ['nothing', [], []],
    ['grid', [{ type: 'edit', edits: { a: grid } }], ['grid']],
    ['all', [{ type: 'edit', edits: { a: { ...grid, ...sections } } }, on('vocal', 'a'), { type: 'mergeGroup', from: 1, into: 2 }], ['grid', 'sections', 'tags', 'group']],
    ['a different track', [{ type: 'edit', edits: { b: grid } }], []],
    ['a tag that came and went', [on('vocal', 'a'), { type: 'tag', ids: ['a'], tag: 'vocal', on: false, before: {} }], []],
  ])('changed parts: %s', (_, actions, parts) => {
    const person = actions.reduce(applyToPerson, EMPTY_PERSON);
    expect(changedParts(a, person)).toEqual(parts);
    expect(shownTrack(a, person) === a).toBe(!parts.length);
  });

  test('a track keeps its object until its own entries change', () => {
    const first = applyToPerson(EMPTY_PERSON, { type: 'edit', edits: { a: grid } });
    const second = applyToPerson(first, { type: 'edit', edits: { b: grid } });
    expect(shownTrack(a, second)).toBe(shownTrack(a, first));
    expect(changedParts(a, second)).toBe(changedParts(a, first));
    expect(shownTrack(a, applyToPerson(second, on('vocal', 'a')))).not.toBe(shownTrack(a, second));
  });

  test('the picture of the file replaces the artwork, and says that it is changed', () => {
    const source: Track = { ...a, cover: 'art', artwork: { version: 'art', file: 'logo', source: 'Deezer', link: '', same: 'song' } };
    const person = applyToPerson(EMPTY_PERSON, { type: 'cover', ids: [a.id], from: 'file' });
    expect(shownTrack(source, person)).toMatchObject({ cover: 'logo', artwork: source.artwork });
    expect(changedParts(source, person)).toEqual(['cover']);
    expect(shownTrack(a, person)).toBe(a);
  });

  test('the voice moves with the beat grid', () => {
    const shown = shownTrack(a, applyToPerson(EMPTY_PERSON, { type: 'edit', edits: { a: grid } }));
    expect([shown.bars, shown.loud.length, shown.vocal!.length]).toEqual([42, 42, 42]);
  });
});

suite('sound groups', () => {
  const layer = (...actions: Action[]) => actions.reduce(applyToPerson, EMPTY_PERSON);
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
    show(layer(...actions), tracks, expected);
  });

  test.each<[string, Action[], Record<string, string[]>]>([
    ['a renamed group', [{ type: 'renameGroup', group: 1, name: 'Deep' }], { Deep: ['a', 'b', 'x'], Bright: ['c', 'y'] }],
    ['a merged group', [{ type: 'mergeGroup', from: 2, into: 1 }], { Dark: ['a', 'b', 'c', 'x', 'y'] }],
    ['a group that merged two times', [{ type: 'mergeGroup', from: 2, into: 1 }, split, { type: 'mergeGroup', from: 1, into: 9 }], { Vocal: ['a', 'b', 'c', 'x', 'y'] }],
    ['a split group', [split], { Dark: ['a', 'x'], Vocal: ['b'], Bright: ['c', 'y'] }],
  ])('%s keeps its meaning when a new map places more music', (_, actions, expected) => {
    const later = [['x', 1], ['y', 2]].map(([id, group]) => ({ id, group, tags: [] }) as unknown as Track);
    show(layer(...actions), [...tracks, ...later], expected);
  });

  function show(person: Person, tracks: Track[], expected: Record<string, string[]>) {
    const shown = tracks.map((t) => shownTrack(t, person));
    const byName = shownGroups(groups, person, shown).map((g) => [g.name, shown.filter((t) => t.group === g.id).map((t) => t.id)]);
    expect(Object.fromEntries(byName)).toEqual(expected);
    expect(byName).toHaveLength(Object.keys(expected).length);
  }
});
