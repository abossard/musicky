import { expect, test } from 'vitest';
import type { Track } from '../../../core/types';
import { foldersOf, sameSongs, toggle } from './summary';

const track = (id: string, artist: string, title: string, folder: string) => ({ id, artist, title, folder }) as Track;
const tracks = [
  track('1', 'Anyma', 'Hypnotized (Remix)', '2025_04'),
  track('2', 'anyma', 'Hypnotized [Remix]', '2025_06'),
  track('3', 'Anyma', 'Hypnotized', '2025_06'),
  track('4', '', '', '2025_10'),
  track('5', '', '', '2025_10'),
];

test('the newest folder is first, with its number of tracks', () => {
  expect(foldersOf(tracks)).toEqual([{ name: '2025_10', tracks: 2 }, { name: '2025_06', tracks: 2 }, { name: '2025_04', tracks: 1 }]);
});

test('two files of one song are together, but not other versions and not tracks without a name', () => {
  expect(sameSongs(tracks).map((copies) => copies.map((t) => t.id))).toEqual([['1', '2']]);
});

test('a second click on a folder takes it out of the session', () => {
  expect(toggle(toggle([], 'a'), 'b')).toEqual(['a', 'b']);
  expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
});
