import { describe, expect, test } from 'vitest';
import type { Track } from '../../../core/types';
import { matcher, sortTracks, tagsOf, type Sort } from './find';
import { splitGroup } from './split';
import { toneScale } from './tone';
import { mixedOrder } from './tour';

type Change = Partial<Track> & { bpm?: number };
const track = (id: string, { bpm = 124, ...change }: Change = {}): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: id, key: '8A', energy: 6, duration: 300,
  grid: { bpm, period: 60 / bpm, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '',
  x: 0.5, y: 0.5, group: 1, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});

describe('search', () => {
  const tracks = [
    track('Cola', { artist: 'CamelPhat & Elderbrook', bpm: 122, key: '5B', genres: ['Melodic House & Techno', 'Tech House'] }),
    track('Déjà Vu 1999', { artist: 'Beyoncé', bpm: 125.6, key: '8A', tags: ['Warm up'], folder: '_03_BANGERS' }),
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
    ['1999', 1],
    ['#warm', 1],
    ['tech house', 1],
    ['warm 8A 125-126', 1],
    ['bangers', 1],
    ['nothing', 0],
  ])('"%s" finds %d', (text, count) => expect(tracks.filter(matcher(text, [])).length).toBe(count));

  test('a tag or a genre limits the result, and the tags in use are known', () => {
    expect(tracks.filter(matcher('', ['Tech House'])).map((t) => t.title)).toEqual(['Cola']);
    expect(tracks.filter(matcher('', ['Warm up'])).map((t) => t.artist)).toEqual(['Beyoncé']);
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
  test.each<[Sort, string]>([
    ['name', 'abCd'],
    ['bpm', 'daCb'],
    ['key', 'dabC'],
    ['energy', 'Cdab'],
  ])('by %s', (sort, order) => expect(sortTracks(tracks, sort, null, []).tracks.map((t) => t.id).join('')).toBe(order));

  test('good next tracks: the best is first, with its fit, and without the tracks in the set', () => {
    const { tracks: next, fits } = sortTracks([...tracks, track('best')], 'next', track('now'), [tracks[0]]);
    expect(next[0].id).toBe('best');
    expect(next.map((t) => t.id)).not.toContain('b');
    expect(fits?.get('best')?.good).toBe(true);
  });
});

test('the tour plays one version of each song, and the groups take turns', () => {
  const songs = ['a', 'b', 'c', 'd', 'e', 'f'].flatMap((name, i) => [track(`${name} (Radio Edit)`, { group: i % 2 }), track(`${name} (Remix)`, { group: i % 2 })]);
  const tour = mixedOrder(songs);
  expect(tour.map((t) => t.title[0]).toSorted().join('')).toBe('abcdef');
  for (const i of [0, 2, 4]) expect(tour[i].group).not.toBe(tour[i + 1].group);
});

describe('split of a group', () => {
  const cluster = (name: string, count: number, x: number, change: Change) =>
    Array.from({ length: count }, (_, i) => track(`${name}${i}`, { x: x + (i % 3) * 0.01, y: 0.3 + (i % 5) * 0.01, ...change }));
  const calm = cluster('calm', 9, 0.2, { bpm: 122, energy: 5 });

  test.each<[string, Change, string[], string]>([
    ['faster', { bpm: 130, energy: 5 }, [], 'Dark, faster'],
    ['stronger', { bpm: 122, energy: 8 }, [], 'Dark, more energy'],
    ['more vocal', { bpm: 122, energy: 5, vocals: 0.6 }, [], 'Dark, more vocals'],
    ['the name is in use', { bpm: 130, energy: 8, vocals: 0.1 }, ['Dark, faster', 'Dark, more energy'], 'Dark, more vocals'],
    ['the same sound', { bpm: 122, energy: 5 }, [], 'Dark, second part'],
  ])('the smaller part is new: %s', (_, change, used, name) => {
    const part = cluster('new', 5, 0.6, change);
    const split = splitGroup([...calm, ...part, track('no place', { x: null, y: null })], 'Dark, deep', used)!;
    expect(split.ids.toSorted()).toEqual(part.map((t) => t.id).toSorted());
    expect(split.name).toBe(name);
  });

  test.each([
    ['one track', calm.slice(0, 1)],
    ['all at one place', [track('a'), track('b')]],
    ['no places', [track('a', { x: null }), track('b', { x: null })]],
  ])('not possible with %s', (_, tracks) => expect(splitGroup(tracks, 'Dark', [])).toBeNull());
});

test('a few extreme tracks do not change the scale of the dots', () => {
  const tracks = [...Array.from({ length: 200 }, (_, i) => track(`${i}`, { bpm: 120 + (i % 11) })), track('slow', { bpm: 65 }), track('fast', { bpm: 174 })];
  const { low, high, tone } = toneScale(tracks, 'tempo');
  expect([low, high]).toEqual(['120', '130 BPM']);
  expect([65, 120, 125, 130, 174].map((bpm) => tone(track('x', { bpm })))).toEqual([0, 0, 0.5, 1, 1]);
});
