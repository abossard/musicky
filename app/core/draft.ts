import { energyOf, fit, type Fit } from './fit';
import { songName } from './songs';
import type { Track, TrackId } from './types';

export interface Suggestion {
  track: Track;
  fit: Fit;
}

/** The best tracks to play after `from`, without a song that is already in use. */
export function suggest(from: Track, pool: Track[], used: Track[], wantedEnergy: number, count: number): Suggestion[] {
  const names = new Set([from, ...used].map(songName));
  const ranked = pool
    .filter((t) => !t.missing && !names.has(songName(t)))
    .map((track) => ({ track, fit: fit(from, track, wantedEnergy) }))
    .sort((a, b) => a.fit.cost - b.fit.cost);
  const out: Suggestion[] = [];
  for (const s of ranked) {
    if (out.length === count) break;
    if (names.has(songName(s.track))) continue;
    names.add(songName(s.track));
    out.push(s);
  }
  return out;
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

/** The energy goal for each place, along the line that the person drew. The points of the line have equal distances. */
export const goalsAlong = (energy: number[], count: number): number[] =>
  Array.from({ length: count }, (_, i) => {
    const at = ((i + 0.5) / count) * (energy.length - 1);
    const left = Math.floor(at);
    return energy[left] + (at - left) * (energy[left + 1] - energy[left]);
  });

/** The phase of the track at place `i`, when the phases get equal parts of the set. */
export const phaseAt = (phases: string[], i: number, count: number) => phases[Math.floor((i / count) * phases.length)] ?? '';

/**
 * A first set from the pool: start calm, if possible with a known key and energy, then follow the best fit along the energy curve.
 * `chance`, from 0 to 1, chooses one of the good first tracks, so that a second draft is a different set.
 */
export function draftSet(pool: Track[], phases: string[], count: number, chance = 0): { id: TrackId; phase: string }[] {
  const goals = energyCurve(count, phases);
  const distance = (t: Track) => Math.abs(energyOf(t) - goals[0]) + (t.energy == null || !t.key ? 10 : 0);
  const known = pool.filter((t) => !t.missing).sort((a, b) => distance(a) - distance(b) || a.grid.bpm - b.grid.bpm || a.id.localeCompare(b.id));
  const starts = known.filter((t) => distance(t) === distance(known[0]));
  const start = starts[Math.floor(chance * starts.length)];
  if (!start || !count) return [];
  const picked = [start];
  while (picked.length < count) {
    const next = suggest(picked[picked.length - 1], pool, picked, goals[picked.length], 1)[0];
    if (!next) break;
    picked.push(next.track);
  }
  return picked.map((t, i) => ({ id: t.id, phase: phaseAt(phases, i, picked.length) }));
}
