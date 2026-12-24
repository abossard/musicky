import { expect, test } from 'vitest';
import { said, type Said } from './said';
import { similarTo, suggestGroup, type Sounds } from './similar';
import type { Track } from './types';

const track = (id: string, change: Partial<Track> & { bpm?: number } = {}): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: id, key: '8A', energy: 6, duration: 300,
  grid: { bpm: change.bpm ?? 124, period: 60 / 124, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '',
  x: 0.5, y: 0.5, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});
/** A sound with one value for the tone of the loud bars, and the stem levels. */
const sound = (tone = 0, stems = [0, 0, 0, 0, 0]) => [...Array<number>(12).fill(tone), ...Array<number>(24).fill(0), ...stems];

test('the nearest songs come first, and each one is near one of the start songs', () => {
  const [a, b, c, d, silent] = ['a', 'b', 'c', 'd', 'silent'].map((id) => track(id));
  const sounds: Sounds = { a: sound(0), b: sound(100), c: sound(90), d: sound(20) };
  const found = similarTo([a, b], [a, b, c, d, silent], sounds);
  expect(found.map((f) => `${f.track.id} ${f.near.id}`)).toEqual(['c b', 'd a']);
  expect(similarTo([silent], [a, b], sounds)).toEqual([]);
});

const [sameKick, sameTempo] = [said('core_same_kick'), said('core_same_tempo')];
test.each<[string, number[], Partial<Track> & { bpm?: number }, Said[]]>([
  ['the same song', sound(), {}, [said('core_same_timbre'), sameKick, sameTempo, said('core_same_key')]],
  ['a near song', sound(25, [0, 0, 60, -50, 0]), { bpm: 126, key: '9A' }, [said('core_similar_timbre'), sameKick, said('core_more_hats'), said('core_bpm_faster', { bpm: 2 })]],
  ['a far song', sound(100, [20, 20, 20, 20, 20]), { bpm: 122, key: '9A' }, [said('core_different_timbre'), said('core_bpm_slower', { bpm: 2 }), said('core_key_to_key', { from: '8A', to: '9A' })]],
  ['half tempo and no key', sound(35, [20, 20, 20, -45, 20]), { bpm: 62, key: null }, [said('core_less_vocals'), sameTempo]],
])('reasons for %s', (_, numbers, change, expected) => {
  const [found] = similarTo([track('a')], [track('b', change)], { a: sound(), b: numbers });
  expect(found.reasons).toEqual(expected);
});

const ids = (from: number, count: number) => Array.from({ length: count }, (_, i) => `s${from + i}`);
/** Songs with these tones, one after the other. */
const library = (...tones: number[]) => ({ tracks: ids(0, tones.length).map((id) => track(id)), sounds: Object.fromEntries(tones.map((tone, i) => [`s${i}`, sound(tone)])) });

test.each<[string, number[], string[], string[]]>([
  ['the tightest place', [0, 10, 20, 30, 40, 100, 101, 102, 103, 104], [], ids(5, 5)],
  ['the next place when the first one is seen', [0, 10, 20, 30, 40, 100, 101, 102, 103, 104], ids(5, 5), ids(0, 5)],
  ['at most 12 songs', Array(20).fill(0), [], ids(0, 12)],
  ['nothing when fewer than 5 are close', [0, 1, 2, 3, 100], [], []],
])('a group: %s', (_, tones, seen, expected) => {
  const { tracks, sounds } = library(...tones);
  expect(suggestGroup(tracks, sounds, new Set(seen)).map((t) => t.id).sort()).toEqual([...expected].sort());
});

test.each([
  ['one file of each track', 's0', ['s0', 's2', 's3', 's4', 's5']],
  ['each version of a song', 's0 (Remix)', ids(0, 6)],
])('a group has %s', (_, title, expected) => {
  const { tracks, sounds } = library(0, 0, 1, 2, 3, 4);
  tracks[0] = track('s0', { sound: 'same' });
  tracks[1] = track('s1', { sound: 'same', title });
  expect(suggestGroup(tracks, sounds, new Set()).map((t) => t.id).sort()).toEqual(expected);
});
