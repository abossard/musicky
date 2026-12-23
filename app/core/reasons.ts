import { energyOf, fit, KEY_WORDS, SOUND_WORDS, tempoWords } from './fit';
import type { Link } from './graph';
import { said, type Said } from './said';
import type { Track } from './types';

/** Why one song goes well into another one, or not. There are five reasons, always in this order. */
export interface Reason {
  of: 'key' | 'tempo' | 'sound' | 'energy' | 'voices';
  /** Short words for the screen, such as "compatible key". */
  text: Said;
  grade: 'good' | 'possible' | 'weak';
}

const KEY_GRADE = { 'same key': 'good', 'neighbour key': 'good', 'relative key': 'good', 'key unknown': 'possible', 'key clash': 'weak' } as const;
const SOUND_GRADE = { 'similar sound': 'good', 'related sound': 'good', 'different sound': 'possible', 'sound unknown': 'possible' } as const;

/** Up to the first limit it is good, up to the second one it is possible. */
const grade = (size: number, good: number, possible: number): Reason['grade'] => (size <= good ? 'good' : size <= possible ? 'possible' : 'weak');

export function reasonsFor(from: Track, to: Track, link?: Link): Reason[] {
  const { key, tempo, sound, voices } = fit(from, to, energyOf(to), link);
  const step = energyOf(to) - energyOf(from);
  const energy = () => (step ? said('core_energy_step', { sign: step > 0 ? '+' : '−', amount: Math.abs(step) }) : said('core_same_energy'));
  const clash = () => (voices ? said('core_vocal_clash', { count: voices }) : said('core_no_vocal_clash'));
  return [
    { of: 'key', text: KEY_WORDS[key], grade: KEY_GRADE[key] },
    { of: 'tempo', text: tempoWords(tempo), grade: grade(Math.abs(tempo), 2, 4) },
    { of: 'sound', text: SOUND_WORDS[sound], grade: SOUND_GRADE[sound] },
    { of: 'energy', text: from.energy == null || to.energy == null ? said('core_unknown_energy') : energy(), grade: grade(Math.abs(step), 1, 2) },
    { of: 'voices', text: voices == null ? said('core_unknown_vocals') : clash(), grade: grade(voices ?? 2, 1, 4) },
  ];
}
