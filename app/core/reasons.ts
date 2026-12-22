import { energyOf, fit } from './fit';
import type { Link } from './graph';
import type { Track } from './types';

/** Why one song goes well into another one, or not. There are five reasons, always in this order. */
export interface Reason {
  of: 'key' | 'tempo' | 'sound' | 'energy' | 'voices';
  /** Short words for the screen, such as "next key" or "+1.6%". */
  text: string;
  grade: 'good' | 'possible' | 'weak';
}

const KEY = {
  'same key': ['same key', 'good'],
  'neighbour key': ['next key', 'good'],
  'relative key': ['relative key', 'good'],
  'key unknown': ['key unknown', 'possible'],
  'key clash': ['keys clash', 'weak'],
} as const;
const SOUND = { 'similar sound': 'good', 'related sound': 'good', 'different sound': 'possible', 'sound unknown': 'possible' } as const;

/** Up to the first limit it is good, up to the second one it is possible. */
const grade = (size: number, good: number, possible: number): Reason['grade'] => (size <= good ? 'good' : size <= possible ? 'possible' : 'weak');

export function reasonsFor(from: Track, to: Track, link?: Link): Reason[] {
  const { key, tempo, sound, voices } = fit(from, to, energyOf(to), link);
  const step = energyOf(to) - energyOf(from);
  const signed = (value: number, digits = 0) => `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)}`;
  const [keyText, keyGrade] = KEY[key];
  return [
    { of: 'key', text: keyText, grade: keyGrade },
    { of: 'tempo', text: Math.abs(tempo) < 0.05 ? 'same tempo' : `tempo ${signed(tempo, 1)}%`, grade: grade(Math.abs(tempo), 2, 4) },
    { of: 'sound', text: sound, grade: SOUND[sound] },
    { of: 'energy', text: from.energy == null || to.energy == null ? 'energy unknown' : step ? `energy ${signed(step)}` : 'same energy', grade: grade(Math.abs(step), 1, 2) },
    { of: 'voices', text: voices == null ? 'voices unknown' : voices ? `two voices in ${voices} ${voices === 1 ? 'bar' : 'bars'}` : 'voices free', grade: grade(voices ?? 2, 1, 4) },
  ];
}
