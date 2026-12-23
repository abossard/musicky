import { expect, test } from 'vitest';
import { graphOf, newLink } from '../../../core/graph';
import { applyToPerson, EMPTY_PERSON } from '../../../core/person';
import { apply, EMPTY_SESSION } from '../../../core/session';
import type { SessionState } from '../../../core/types';
import { addAfter, goThere, linkAndGoOn, openSteps } from './steps';
import { said } from '../../../core/said';

/** "a b* | c": a and b in the first phase, c in the second one, and b is aside. */
const read = (text: string): SessionState => {
  const phases = text.split('|').map((_, i) => `phase ${i + 1}`);
  const set = text.split('|').flatMap((part, i) => part.split(' ').filter(Boolean).map((id) => ({ id: id[0], phase: phases[i], ...(id[1] && { aside: true as const }) })));
  return { ...EMPTY_SESSION, phases, set };
};
const write = ({ phases, set }: SessionState) => phases.map((p) => set.filter((s) => s.phase === p).map((s) => s.id + (s.aside ? '*' : '')).join(' ')).join(' | ');
const pair = (text: string) => ({ from: text[0], to: text[1] });

test.each<[string, string, string, string]>([
  ['the songs between go aside', 'a b | c d', 'ad', 'a b* | c* d'],
  ['a song that is aside comes after the first one', 'a b | c d*', 'ad', 'a | d b c'],
  ['a song from before comes after the first one', 'a b c', 'ca', 'b c a'],
  ['the first song is aside, so it comes to the end of its phase', 'a b* | c d', 'bd', 'a b | c* d'],
  ['it goes there already', 'a b* | c', 'ac', 'a b* | c'],
])('the route goes from one song into the other one: %s', (_, before, step, after) => {
  const state = read(before);
  const action = goThere(state, pair(step));
  const phases = (s: SessionState) => s.set.filter((x) => !x.aside).map((x) => x.id).join('');
  expect(phases(action ? apply(state, action) : state)).toBe(phases(read(after)));
  expect(action === null).toBe(before === after);
});

test.each<[string, string, string, string, string[]]>([
  ['a new song at the end of the route', 'a b', 'bx', 'a b x', ['b>x']],
  ['a new song in the middle of the route comes aside', 'a b', 'ax', 'a x* b', ['a>x']],
  ['a song that is aside, from the end of the route', 'a b*', 'ab', 'a b', ['a>b']],
  ['two songs of the route only get the link', 'a b c', 'ac', 'a b c', ['a>c']],
  ['all of it is done', 'a b', 'za', 'a b', ['z>a']],
])('link and go on: %s', (_, before, step, after, links) => {
  const known = graphOf([newLink('z', 'a')], ['z', 'a']);
  const action = linkAndGoOn(read(before), known, pair(step), said('core_step_link'));
  expect(write(action ? apply(read(before), action) : read(before))).toBe(after);
  expect(Object.keys(action ? applyToPerson(EMPTY_PERSON, action).links : { 'z>a': 0 })).toEqual(links);
});

test.each([
  ['after a song of the route', 'a b | c', 'b', 'a b x | c'],
  ['after a song that is aside, so it is aside too', 'a b* | c', 'b', 'a b* | c x*'],
])('add a new song %s', (_, before, from, after) => {
  const state = apply(read(before), addAfter(read(before), from, 'x'));
  expect(state.set.find((s) => s.id === 'x')).toMatchObject(from === 'b' && before.includes('*') ? { phase: 'phase 1', aside: true } : { phase: 'phase 1' });
  expect(state.set.filter((s) => !s.aside).map((s) => s.id).join('')).toBe(read(after).set.filter((s) => !s.aside).map((s) => s.id).join(''));
});

test('the steps of the route without a link', () => {
  expect(openSteps(read('a b* c | d e'), graphOf([newLink('a', 'c'), newLink('d', 'c')], ['a', 'c', 'd']))).toEqual([pair('cd'), pair('de')]);
});
