import { expect, test } from 'vitest';
import { reasonsFor } from './reasons';
import { said, type Said } from './said';
import type { Track } from './types';

const track = (change: Partial<Track> & { bpm?: number } = {}): Track => ({
  id: 'a', file: 'a.mp3', folder: 'new', artist: 'Artist', title: 'Title', key: '8A', energy: 6, duration: 300,
  grid: { bpm: change.bpm ?? 125, period: 0.48, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '', vocal: '1'.repeat(100),
  x: 0.5, y: 0.5, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false, ...change,
});

const [sameKey, sameTempo, similar, sameEnergy, noClash] = [said('core_same_key'), said('core_same_tempo'), said('core_similar_timbre'), said('core_same_energy'), said('core_no_vocal_clash')];
const tempo = (sign: string, percent: number) => said('core_tempo_change', { sign, percent });
const energy = (sign: string, amount: number) => said('core_energy_step', { sign, amount });

test.each<[string, Partial<Track> & { bpm?: number }, Said[], string]>([
  ['the same values', {}, [sameKey, sameTempo, similar, sameEnergy, noClash], 'good good good good good'],
  ['near values', { key: '9A', bpm: 129, x: 0.7, energy: 8 }, [said('core_compatible_key'), tempo('+', 3.2), said('core_related_timbre'), energy('+', 2), noClash], 'good possible good possible good'],
  ['far values', { key: '2B', bpm: 117, x: 0.9, energy: 3 }, [said('core_key_clash'), tempo('−', 6.4), said('core_different_timbre'), energy('−', 3), noClash], 'weak weak possible weak good'],
  ['unknown values', { key: null, x: null, energy: null, vocal: undefined }, [said('core_unknown_key'), sameTempo, said('core_unknown_timbre'), said('core_unknown_energy'), said('core_unknown_vocals')], 'possible good possible good possible'],
])('%s', (_, to, texts, grades) => {
  const reasons = reasonsFor(track(), track(to));
  expect(reasons.map((r) => r.text)).toEqual(texts);
  expect(reasons.map((r) => r.grade).join(' ')).toBe(grades);
});
