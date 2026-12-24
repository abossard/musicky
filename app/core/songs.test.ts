import { expect, test } from 'vitest';
import { firstOfEach, identityOf, withoutCopies } from './songs';
import type { Track } from './types';

const ONE = { id: 'one', sound: 'aaaa', artist: 'Rihanna, Calvin Harris', title: 'We Found Love (Radio Edit)', duration: 215.2, missing: false, inVirtualDj: false } as Track;

test.each<[string, Partial<Track>, boolean]>([
  ['the same file at a second place', {}, true],
  ['the same names and a different sound', { sound: 'bbbb' }, false],
  ['a remix', { title: 'We Found Love (Remix)' }, false],
  ['a title without the version', { title: 'We Found Love' }, false],
  ['the title in capital letters', { title: 'WE FOUND LOVE (Radio Edit)' }, false],
  ['the artists in a different order', { artist: 'Calvin Harris, Rihanna' }, false],
  ['a remixer in the tag', { release: { remixer: 'Cahill' } }, false],
  ['a different album', { release: { album: 'Summer' } }, false],
  ['a different genre', { genres: ['House'] }, false],
  ['a different energy', { energy: 7 }, false],
  ['a different key', { key: '8A' }, false],
  ['a different artwork', { cover: 'file-b' }, false],
  ['a different length', { duration: 215.3 }, false],
  ['a file whose sound Musicky cannot read', { sound: undefined }, false],
])('%s is the same track: %s', (_, change, isSame) => {
  const other = { ...ONE, id: 'two', ...change };
  expect(identityOf(other) === identityOf(ONE)).toBe(isSame);
  expect(withoutCopies([ONE, other], new Set())).toHaveLength(isSame ? 1 : 2);
  expect(firstOfEach([{ track: other }], [ONE], 1)).toHaveLength(isSame ? 0 : 1);
  expect(firstOfEach([{ track: ONE }, { track: other }], [], 9)).toHaveLength(isSame ? 1 : 2);
});

test('of two copies, the one with tags shows', () => {
  const tagged = { ...ONE, id: 'two', tags: ['late'] };
  expect(withoutCopies([{ ...ONE, inVirtualDj: true }, tagged], new Set())).toEqual([tagged]);
});

test('two files without a known sound are never one track', () => {
  const silent = { ...ONE, sound: undefined };
  expect(withoutCopies([silent, { ...silent, id: 'two' }], new Set())).toHaveLength(2);
});
