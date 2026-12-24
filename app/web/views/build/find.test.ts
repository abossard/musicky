import { expect, test } from 'vitest';
import type { Track } from '../../../core/types';
import { findSongs } from './find';

const track = (id: string, artist: string, title: string, change: Partial<Track> = {}) => ({ id, artist, title, key: '8A', grid: { bpm: 124 }, tags: [], missing: false, ...change }) as unknown as Track;
const tracks = [track('a', 'RÜFÜS DU SOL', 'Innerbloom', { sound: 'bloom' }), track('b', 'Bloom', 'Lately'), track('c', 'Nobody', 'Bloom Again', { tags: ['vocal'] }), track('d', 'Gone', 'Bloom', { missing: true }), track('e', 'RÜFÜS DU SOL', 'Innerbloom', { sound: 'bloom' })];

test.each([
  ['a title that starts with it goes before a name', 'bloom', '', 'cab'],
  ['the songs of the set go first', 'bloom', 'b', 'bca'],
  ['all words, without marks', 'rufus inner', '', 'a'],
  ['of two copies, the one in the set', 'rufus', 'e', 'e'],
  ['key, tempo and tag', '8a 124 vocal', '', 'c'],
  ['a song of the set without a file', 'gone', 'd', 'd'],
  ['no song', 'xyz', '', ''],
  ['no words', '  ', '', ''],
])('%s', (_, text, inSet, wanted) => expect(findSongs(text, tracks, new Set(inSet), 9).map((t) => t.id).join('')).toBe(wanted));
