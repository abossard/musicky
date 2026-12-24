import { expect, test } from 'vitest';
import type { Track } from '../../../core/types';
import { duplicatesOf, foldersOf, toggle } from './summary';

const track = (id: string, artist: string, title: string, folder: string, sound?: string) => ({ id, artist, title, folder, sound, duration: 200 }) as Track;
const tracks = [
  track('1', 'Anyma', 'Hypnotized (Remix)', '2025_04', 'a'),
  track('2', 'Anyma', 'Hypnotized (Remix)', '2025_06', 'a'),
  track('3', 'Anyma', 'Hypnotized (Remix)', '2025_06', 'b'),
  track('4', 'Anyma', 'Hypnotized', '2025_10', 'a'),
  track('5', 'Anyma', 'Hypnotized', '2025_10'),
];

test('the newest folder is first, with its number of tracks', () => {
  expect(foldersOf(tracks)).toEqual([{ name: '2025_10', tracks: 2 }, { name: '2025_06', tracks: 2 }, { name: '2025_04', tracks: 1 }]);
});

test('only files with the same sound and the same names are duplicates', () => {
  expect(duplicatesOf(tracks).map((copies) => copies.map((t) => t.id))).toEqual([['1', '2']]);
});

test('a second click on a folder takes it out of the session', () => {
  expect(toggle(toggle([], 'a'), 'b')).toEqual(['a', 'b']);
  expect(toggle(['a', 'b'], 'a')).toEqual(['b']);
});
