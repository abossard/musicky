import { describe, expect, test } from 'vitest';
import { suggest } from './draft';
import { describeFit, fit, keyRelation, tempoChange } from './fit';
import { newLink } from './graph';
import { songName, withoutCopies } from './songs';
import type { Track } from './types';
import { said, type Said } from './said';

const track = (id: string, change: Partial<Track> & { bpm?: number } = {}): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: id, key: '8A', energy: 6, duration: 300,
  grid: { bpm: change.bpm ?? 124, period: 60 / 124, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '',
  x: 0.5, y: 0.5, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});

test.each([
  ['8A', '8A', 'same key'],
  ['8A', '8B', 'relative key'],
  ['8A', '9A', 'neighbour key'],
  ['12B', '1B', 'neighbour key'],
  ['1A', '12A', 'neighbour key'],
  ['8A', '9B', 'key clash'],
  ['8A', '2A', 'key clash'],
  ['8A', null, 'key unknown'],
  ['8A', 'F minor', 'key unknown'],
] as const)('key %s to %s: %s', (a, b, expected) => {
  expect(keyRelation(a, b)).toBe(expected);
  expect(keyRelation(b, a)).toBe(expected);
});

test.each([
  [120, 126, 5],
  [126, 120, -4.76],
  [128, 64, 0],
  [87, 174, 0],
  [100, 100, 0],
])('tempo %d to %d changes by %d percent', (from, to, expected) => expect(tempoChange(from, to)).toBeCloseTo(expected, 1));

test('the fit in words', () => {
  expect(describeFit(fit(track('a'), track('b', { key: '9A', bpm: 125, x: 0.7 })))).toEqual(said('core_list', { items: [said('core_compatible_key'), said('core_tempo_change', { sign: '+', percent: 0.8 }), said('core_related_timbre')] }));
  expect(describeFit(fit(track('a'), track('b', { key: null, x: null })))).toEqual(said('core_list', { items: [said('core_unknown_key'), said('core_same_tempo'), said('core_unknown_timbre')] }));
});

describe('voices in the change', () => {
  // 100 bars, and the change is in the last 16 bars of the first song.
  const sings = (from: number, to: number) => Array.from({ length: 100 }, (_, bar) => (bar >= from && bar < to ? '7' : '1')).join('');
  const at = (bar: number) => (bar * 4 * 60) / 124;
  test.each<[string, string | undefined, string | undefined, start: number, number | null]>([
    ['both sing for a moment', sings(80, 90), sings(0, 20), 0, 6],
    ['the first song is silent', sings(20, 80), sings(0, 20), 0, 0],
    ['the second song starts after its voice', sings(80, 100), sings(0, 20), 20, 0],
    ['no stems', undefined, sings(0, 20), 0, null],
  ])('%s', (_, a, b, start, bars) => {
    const found = fit(track('a', { vocal: a }), track('b', { vocal: b }), 6, { ...newLink('a', 'b'), out: at(84), in: at(start), bars: 16 });
    expect(found.voices).toBe(bars);
    const items = describeFit(found).values!.items as Said[];
    expect(items.some((item) => item.say === 'core_vocal_clash')).toBe(!!bars);
  });
});

describe('suggest', () => {
  const from = track('now');
  const best = track('best');
  const names = (pool: Track[], used: Track[] = [], energy = 6, count = 9) => suggest(from, pool, used, energy, count).map((s) => s.track.id);

  test.each<[string, Track]>([
    ['a key clash', track('worse', { key: '3B' })],
    ['a large tempo change', track('worse', { bpm: 132 })],
    ['a different sound', track('worse', { x: 0.1, y: 0.9 })],
    ['a wrong energy', track('worse', { energy: 9 })],
  ])('%s comes later', (_, worse) => expect(names([worse, best])).toEqual(['best', 'worse']));

  test('never the same song, a used song, or a missing file', () => {
    const pool = [track('copy', { title: 'NOW!' }), track('gone', { missing: true }), track('used-copy', { title: 'Used' }), best, track('best-copy', { title: 'Best' })];
    expect(names(pool, [track('used', { title: 'used' })])).toEqual(['best']);
  });

  test('stops at the count', () => expect(names([best, track('second', { bpm: 125 }), track('third', { bpm: 126 })], [], 6, 2)).toEqual(['best', 'second']));
});

describe('songs and copies', () => {
  test.each([
    ['No Bad Vibes (Radio Edit)', 'Jazzy & Kilimanjaro', 'No Bad Vibes (Extended Mix)', 'Jazzy & Kilimanjaro ft Gyakie', true],
    ['Faded [HNTR Remix]', 'ZHU', 'Faded', 'ZHU', true],
    ['Faded', 'ZHU', 'Faded', 'Alan Walker', false],
    ['(Intro)', 'Artist', '(Outro)', 'Artist', false],
  ])('%s of %s and %s of %s: the same song is %s', (title, artist, otherTitle, otherArtist, same) => {
    expect(songName(track('a', { title, artist })) === songName(track('b', { title: otherTitle, artist: otherArtist }))).toBe(same);
  });

  test('a file copy shows one time, and a track of the set always shows', () => {
    const copy = { title: 'Dawn', artist: 'Adapt', duration: 300 };
    const tracks = [track('gone', { ...copy, missing: true }), track('plain', copy), track('known', { ...copy, inVirtualDj: true }), track('long', { ...copy, duration: 420 })];
    const ids = (keep: string[]) => withoutCopies(tracks, new Set(keep)).map((t) => t.id);
    expect(ids([])).toEqual(['known', 'long']);
    expect(ids(['plain'])).toEqual(['plain', 'long']);
  });
});
