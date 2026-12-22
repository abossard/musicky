import { byFit, type Fit } from './fit';
import { firstSongs, songName } from './songs';
import type { Track } from './types';

export interface Suggestion {
  track: Track;
  fit: Fit;
}

/** The best tracks to play after `from`, without a song that is already in use. */
export function suggest(from: Track, pool: Track[], used: Track[], wantedEnergy: number, count: number): Suggestion[] {
  return firstSongs(byFit(from, pool.filter((t) => !t.missing), wantedEnergy), [from, ...used].map(songName), count);
}

/** The phase of the track at place `i`, when the phases get equal parts of the set. */
export const phaseAt = (phases: string[], i: number, count: number) => phases[Math.floor((i / count) * phases.length)] ?? '';
