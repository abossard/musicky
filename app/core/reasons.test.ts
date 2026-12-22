import { expect, test } from 'vitest';
import { reasonsFor } from './reasons';
import type { Track } from './types';

const track = (change: Partial<Track> & { bpm?: number } = {}): Track => ({
  id: 'a', file: 'a.mp3', folder: 'new', artist: 'Artist', title: 'Title', key: '8A', energy: 6, duration: 300,
  grid: { bpm: change.bpm ?? 125, period: 0.48, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '', vocal: '1'.repeat(100),
  x: 0.5, y: 0.5, group: null, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});

test.each<[string, Partial<Track> & { bpm?: number }, string, string]>([
  ['the same values', {}, 'same key, same tempo, similar sound, same energy, voices free', 'good good good good good'],
  ['near values', { key: '9A', bpm: 129, x: 0.7, energy: 8 }, 'next key, tempo +3.2%, related sound, energy +2, voices free', 'good possible good possible good'],
  ['far values', { key: '2B', bpm: 117, x: 0.9, energy: 3 }, 'keys clash, tempo −6.4%, different sound, energy −3, voices free', 'weak weak possible weak good'],
  ['unknown values', { key: null, x: null, energy: null, vocal: undefined }, 'key unknown, same tempo, sound unknown, energy unknown, voices unknown', 'possible good possible good possible'],
])('%s', (_, to, texts, grades) => {
  const reasons = reasonsFor(track(), track(to));
  expect(reasons.map((r) => r.text).join(', ')).toBe(texts);
  expect(reasons.map((r) => r.grade).join(' ')).toBe(grades);
});
