import { describe, expect, test } from 'vitest';
import type { Track } from '../../../core/types';
import { matcher, sortTracks, tagsOf, type Sort } from './find';
import { toneScale } from './tone';
import { mixedOrder } from './tour';

type Change = Partial<Track> & { bpm?: number };
const track = (id: string, { bpm = 124, ...change }: Change = {}): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: id, key: '8A', energy: 6, duration: 300,
  grid: { bpm, period: 60 / bpm, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '',
  x: 0.5, y: 0.5, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});

describe('search', () => {
  const tracks = [
    track('Cola', { artist: 'CamelPhat & Elderbrook', bpm: 122, key: '5B', genres: ['Melodic House & Techno', 'Tech House'] }),
    track('Déjà Vu 1999', { artist: 'Beyoncé', bpm: 125.57, key: '8A', tags: ['Warm up'], folder: '_03_BANGERS' }),
    track('Bad 8A', { artist: 'Tiësto & KØLSCH', bpm: 126, key: '1B' }),
  ];
  test.each([
    ['', 3],
    ['cola', 1],
    ['PHAT col', 1],
    ['deja beyonce', 1],
    ['tiesto kolsch', 1],
    ['8a', 1],
    ['5b', 1],
    ['124-126', 2],
    ['126 - 124', 2],
    ['126', 2],
    ['126-132', 2],
    ['125.6-125.9', 1],
    ['125.6', 1],
    ['1999', 1],
    ['#warm', 1],
    ['tech house', 1],
    ['warm 8A 125-126', 1],
    ['bangers', 1],
    ['nothing', 0],
  ])('"%s" finds %d', (text, count) => expect(tracks.filter(matcher(text)).length).toBe(count));

  test('the tags in use are known', () => {
    expect(tagsOf([...tracks, track('x', { tags: ['dark', 'Warm up'] })])).toEqual([{ tag: 'Warm up', count: 2 }, { tag: 'dark', count: 1 }]);
  });
});

describe('sort', () => {
  const tracks = [
    track('b', { bpm: 128, key: '10A', energy: null }),
    track('a', { bpm: 124, key: '2B', energy: 5 }),
    track('C', { bpm: 126, key: null, energy: 8 }),
    track('d', { bpm: 122, key: '2A', energy: 6 }),
  ];
  test.each<[Exclude<Sort, 'like'>, string]>([
    ['name', 'abCd'],
    ['bpm', 'daCb'],
    ['key', 'dabC'],
    ['energy', 'Cdab'],
  ])('by %s', (sort, order) => expect(sortTracks(tracks, sort, null, []).tracks.map((t) => t.id).join('')).toBe(order));

  test('good next tracks: the best is first, with its fit, and without the tracks in the set', () => {
    const { tracks: next, why } = sortTracks([...tracks, track('best')], 'next', track('now'), [tracks[0]]);
    expect(next[0].id).toBe('best');
    expect(next.map((t) => t.id)).not.toContain('b');
    expect(why?.get('best')?.good).toBe(true);
  });
});

test('the tour plays each version one time, a copy of a file not again, and each next track is far away on the map', () => {
  const songs = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((name, i) => [track(`${name} (Radio Edit)`, { x: i / 10, sound: name }), track(`${name} (Remix)`, { x: i / 10 })]);
  const tour = mixedOrder([...songs, { ...songs[0], id: 'copy' }]);
  expect(tour.map((t) => t.title[0]).join('')).toBe('adadbebecfcf');
  songs.push({ ...songs[0], id: 'copy' });
  expect(mixedOrder(songs)).toEqual(tour);
});

test('a few extreme tracks do not change the scale of the dots', () => {
  const tracks = [...Array.from({ length: 200 }, (_, i) => track(`${i}`, { bpm: 120 + (i % 11) })), track('slow', { bpm: 65 }), track('fast', { bpm: 174 })];
  const { low, high, tone } = toneScale(tracks, 'tempo');
  expect([low, high]).toEqual(['120', '130 BPM']);
  expect([65, 120, 125, 130, 174].map((bpm) => tone(track('x', { bpm })))).toEqual([0, 0, 0.5, 1, 1]);
});
