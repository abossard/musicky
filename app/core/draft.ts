import { byFit, type Fit } from './fit';
import { songName } from './songs';
import type { Track } from './types';

export interface Suggestion {
  track: Track;
  fit: Fit;
}

/** The best tracks to play after `from`, without a song that is already in use. */
export function suggest(from: Track, pool: Track[], used: Track[], wantedEnergy: number, count: number): Suggestion[] {
  const names = new Set([from, ...used].map(songName));
  const isNew = ({ track }: Suggestion) => {
    const name = songName(track);
    return !names.has(name) && names.add(name);
  };
  return byFit(from, pool.filter((t) => !t.missing), wantedEnergy).filter(isNew).slice(0, count);
}

/** Energy goal for each place in a set of `count` tracks: a slow rise, the top in the middle of the phase "peak", a soft landing. Without this phase, the top is at three quarters. */
export function energyCurve(count: number, phases: string[] = []): number[] {
  const peak = phases.findIndex((phase) => /peak/i.test(phase));
  const top = peak < 0 ? 0.75 : (peak + 0.5) / phases.length;
  return Array.from({ length: count }, (_, i) => {
    const p = (i + 0.5) / count;
    return Math.round(p <= top ? 4 + 4.5 * (p / top) : 8.5 - 2.5 * ((p - top) / (1 - top)));
  });
}

/** The phase of the track at place `i`, when the phases get equal parts of the set. */
export const phaseAt = (phases: string[], i: number, count: number) => phases[Math.floor((i / count) * phases.length)] ?? '';
