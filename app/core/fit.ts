import { voicesTogether } from './change';
import type { Link } from './graph';
import type { Track } from './types';

/** How well one track follows another. Lower cost is better. */
export interface Fit {
  key: 'same key' | 'neighbour key' | 'relative key' | 'key clash' | 'key unknown';
  /** Tempo change in percent, after half and double time are considered. */
  tempo: number;
  sound: 'similar sound' | 'related sound' | 'different sound' | 'sound unknown';
  /** Bars of the change in which both voices sing. Null when the stems are not measured. */
  voices: number | null;
  /** Key and tempo fit. */
  good: boolean;
  cost: number;
}

const KEY_COST = { 'same key': 0, 'neighbour key': 0.3, 'relative key': 0.4, 'key unknown': 1.5, 'key clash': 3 } as const;
const MAX_TEMPO = 4;
const LIMIT_TEMPO = 6;
/** For each bar with two voices. A full change of 16 bars costs less than a key clash: a different place for the change can help. */
const VOICE_COST = 0.12;
/** For each step of energy away from the wish. */
const ENERGY_COST = 1.3;

const camelot = (key: string | null) => /^(\d+)([AB])$/.exec(key ?? '');

export function keyRelation(a: string | null, b: string | null): Fit['key'] {
  const from = camelot(a);
  const to = camelot(b);
  if (!from || !to) return 'key unknown';
  const steps = Math.abs(Number(from[1]) - Number(to[1]));
  const distance = Math.min(steps, 12 - steps);
  const sameMode = from[2] === to[2];
  if (distance === 0) return sameMode ? 'same key' : 'relative key';
  return distance === 1 && sameMode ? 'neighbour key' : 'key clash';
}

export function tempoChange(from: number, to: number): number {
  const options = [to, to * 2, to / 2].map((bpm) => ((bpm - from) / from) * 100);
  return options.reduce((best, x) => (Math.abs(x) < Math.abs(best) ? x : best));
}

function soundDistance(a: Track, b: Track): number | null {
  if (a.x == null || a.y == null || b.x == null || b.y == null) return null;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Energy from the MP3 tag, or a middle value when the tag is missing. */
export const energyOf = (track: Track) => track.energy ?? 6;

/** The part of the fit that is quick to find. The voices need the place of the change. */
export function fitWithoutVoices(from: Track, to: Track, wantedEnergy = energyOf(to)): Omit<Fit, 'voices'> {
  const key = keyRelation(from.key, to.key);
  const tempo = tempoChange(from.grid.bpm, to.grid.bpm);
  const distance = soundDistance(from, to);
  const sound = distance == null ? 'sound unknown' : distance < 0.12 ? 'similar sound' : distance < 0.3 ? 'related sound' : 'different sound';
  const cost =
    KEY_COST[key] +
    Math.abs(tempo) * 0.6 +
    (Math.abs(tempo) > LIMIT_TEMPO ? 20 : 0) +
    (distance ?? 0.3) * 4 +
    Math.abs(energyOf(to) - wantedEnergy) * ENERGY_COST +
    (to.energy == null ? 1 : 0);
  return { key, tempo, sound, good: key !== 'key clash' && Math.abs(tempo) <= MAX_TEMPO, cost };
}

/** With a link of the person, the change is at the place that they chose. */
export function fit(from: Track, to: Track, wantedEnergy = energyOf(to), link?: Link): Fit {
  const quick = fitWithoutVoices(from, to, wantedEnergy);
  const voices = voicesTogether(from, to, link);
  return { ...quick, voices, cost: quick.cost + (voices ?? 0) * VOICE_COST };
}

/** The voices can only make a fit worse. So only this number of the best tracks gets the slow look at them. */
const LOOKS = 100;

/** The tracks in the order of their fit after `from`, the best one first. Behind the first hundred, the voices are not known. */
export function byFit(from: Track, pool: Track[], wantedEnergy?: number): { track: Track; fit: Fit }[] {
  const byCost = (a: { fit: { cost: number } }, b: { fit: { cost: number } }) => a.fit.cost - b.fit.cost;
  const quick = pool.map((track) => ({ track, fit: { ...fitWithoutVoices(from, track, wantedEnergy), voices: null } })).sort(byCost);
  const looked = quick.slice(0, LOOKS).map(({ track }) => ({ track, fit: fit(from, track, wantedEnergy) }));
  return [...looked.sort(byCost), ...quick.slice(LOOKS)];
}

export function describeFit(f: Fit): string {
  const size = Math.abs(f.tempo);
  const tempo = size < 0.05 ? 'same tempo' : `tempo ${f.tempo > 0 ? '+' : '−'}${size.toFixed(1)}%`;
  return [f.key, tempo, f.sound, f.voices && `two voices in ${f.voices} ${f.voices === 1 ? 'bar' : 'bars'}`].filter(Boolean).join(', ');
}
