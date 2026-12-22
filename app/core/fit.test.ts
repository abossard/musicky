import { describe, expect, test } from 'vitest';
import { draftSet, energyCurve, goalsAlong, suggest } from './draft';
import { describeFit, fit, keyRelation, tempoChange } from './fit';
import { newLink } from './graph';
import { EMPTY_SESSION } from './session';
import { songName, withoutCopies } from './songs';
import type { Track } from './types';

const track = (id: string, change: Partial<Track> & { bpm?: number } = {}): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: id, key: '8A', energy: 6, duration: 300,
  grid: { bpm: change.bpm ?? 124, period: 60 / 124, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '',
  x: 0.5, y: 0.5, group: null, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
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
  expect(describeFit(fit(track('a'), track('b', { key: '9A', bpm: 125, x: 0.7 })))).toBe('neighbour key, tempo +0.8%, related sound');
  expect(describeFit(fit(track('a'), track('b', { key: null, x: null })))).toBe('key unknown, same tempo, sound unknown');
});

describe('voices in the change', () => {
  // 100 bars: without an outro, the change is in the last 16 bars and starts at bar 1 of the second song.
  const sings = (from: number, to: number) => Array.from({ length: 100 }, (_, bar) => (bar >= from && bar < to ? '7' : '1')).join('');
  const at = (bar: number) => (bar * 4 * 60) / 124;
  test.each<[string, string | undefined, string | undefined, { out: number | null; in: number | null }, number | null]>([
    ['both sing for a moment', sings(80, 90), sings(0, 20), { out: null, in: null }, 6],
    ['the first song is silent', sings(20, 80), sings(0, 20), { out: null, in: null }, 0],
    ['the link starts the second song after its voice', sings(80, 100), sings(0, 20), { out: null, in: at(20) }, 0],
    ['the link leaves the first song in its voice', sings(40, 60), sings(0, 20), { out: at(50), in: null }, 10],
    ['no stems', undefined, sings(0, 20), { out: null, in: null }, null],
  ])('%s', (_, a, b, places, bars) => {
    const found = fit(track('a', { vocal: a }), track('b', { vocal: b }), 6, { ...newLink('a', 'b'), ...places });
    expect(found.voices).toBe(bars);
    expect(/two voices in/.test(describeFit(found))).toBe(!!bars);
  });
});

test.each([
  [[4, 8], 4, [4.5, 5.5, 6.5, 7.5]],
  [[4, 8, 6], 3, [16 / 3, 8, 20 / 3]],
  [[3, 9], 1, [6]],
])('goals along the line %j for %d places', (energy, count, goals) => goalsAlong(energy, count).forEach((goal, i) => expect(goal).toBeCloseTo(goals[i])));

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

describe('draftSet', () => {
  const pool = Array.from({ length: 60 }, (_, i) => track(`t${i}`, { energy: 3 + (i % 7), bpm: 120 + (i % 9), key: `${1 + (i % 12)}A`, x: (i % 10) / 10 }));
  const { phases } = EMPTY_SESSION;

  test('has the wanted length, no track two times, and all phases in their order', () => {
    const set = draftSet(pool, phases, 12);
    expect(new Set(set.map((s) => s.id)).size).toBe(12);
    expect([...new Set(set.map((s) => s.phase))]).toEqual(phases);
    expect(set.map((s) => phases.indexOf(s.phase))).toEqual(set.map((s) => phases.indexOf(s.phase)).toSorted());
  });

  test.each([10, 17, 30])('a set of %d tracks starts calm, and the phase "peak" has the most energy', (count) => {
    const set = draftSet(pool, phases, count);
    const energy = (phase: string) => {
      const values = set.filter((s) => s.phase === phase).map((s) => pool.find((t) => t.id === s.id)!.energy!);
      return values.reduce((sum, e) => sum + e, 0) / values.length;
    };
    expect(pool.find((t) => t.id === set[0].id)!.energy).toBeLessThanOrEqual(5);
    expect(phases.toSorted((a, b) => energy(b) - energy(a))[0]).toBe('peak');
  });

  test('a second draft is a different set', () => {
    const [first, second] = [0, 0.9].map((chance) => draftSet(pool, phases, 12, chance).map((s) => s.id));
    expect(first.filter((id) => second.includes(id)).length).toBeLessThan(9);
  });

  test.each([
    ['no tracks', [], 5, 0],
    ['no wanted tracks', pool, 0, 0],
    ['fewer tracks than wanted', pool.slice(0, 3), 10, 3],
    ['tracks without key and energy', [track('a', { key: null, energy: null }), track('b', { key: null, energy: null })], 5, 2],
  ])('%s', (_, tracks, wanted, expected) => expect(draftSet(tracks, phases, wanted)).toHaveLength(expected));
});

test.each([
  [0, ['starter', 'peak'], []],
  [1, ['starter'], [7]],
  [9, ['starter', 'buildup', 'peak', 'release', 'feature'], [5, 6, 7, 8, 9, 8, 7, 7, 6]],
  [8, ['warm', 'late'], [4, 5, 6, 7, 7, 8, 8, 7]],
])('the energy goals of %d tracks in %j', (count, phases, goals) => expect(energyCurve(count, phases)).toEqual(goals));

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
