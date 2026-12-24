import { expect, test } from 'vitest';
import { firstSongs } from './songs';
import type { Track } from './types';

const track = (artist: string, title = 'We Found Love') => ({ artist, title }) as Track;

test.each<[string, Track, boolean]>([
  ['Rihanna, Calvin Harris', track('Rihanna, Calvin Harris', 'We Found Love (Intro)'), true],
  ['Calvin Harris, Rihanna', track('Rihanna, Calvin Harris'), true],
  ['Calvin Harris & Rihanna', track('Rihanna ft Calvin Harris'), true],
  ['Rihanna', track('Calvin Harris, Rihanna'), true],
  ['Calvin Harris, Rihanna', track('Calvin Harris'), true],
  ['Calvin Harris, Rihanna', track('Rihanna'), true],
  ['Calvin Harris, Rihanna', track('Calvin Harris, Rihanna', 'Stay'), false],
  ['Calvin Harris', track('Rihanna'), false],
])('with a song of "%s" in use, %o is the same song: %s', (used, candidate, isSame) => {
  const list = [{ track: candidate }];
  expect(firstSongs(list, [track(used)], 1)).toEqual(isSame ? [] : list);
});
