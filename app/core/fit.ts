import type { Track, TrackId } from './types';

/** How well one track follows another. Lower cost is better. */
export interface Fit {
  key: 'same key' | 'neighbour key' | 'relative key' | 'key clash' | 'key unknown';
  /** Tempo change in percent, after half and double time are considered. */
  tempo: number;
  sound: 'similar sound' | 'related sound' | 'different sound' | 'sound unknown';
  good: boolean;
  cost: number;
}

const KEY_COST = { 'same key': 0, 'neighbour key': 0.3, 'relative key': 0.4, 'key unknown': 1.5, 'key clash': 3 } as const;
const MAX_TEMPO = 4;
const LIMIT_TEMPO = 6;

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

export function soundDistance(a: Track, b: Track): number | null {
  if (a.x == null || a.y == null || b.x == null || b.y == null) return null;
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/** Energy from the MP3 tag, or a middle value when the tag is missing. */
export const energyOf = (track: Track) => track.energy ?? 6;

export function fit(from: Track, to: Track, wantedEnergy = energyOf(to)): Fit {
  const key = keyRelation(from.key, to.key);
  const tempo = tempoChange(from.grid.bpm, to.grid.bpm);
  const distance = soundDistance(from, to);
  const sound = distance == null ? 'sound unknown' : distance < 0.12 ? 'similar sound' : distance < 0.3 ? 'related sound' : 'different sound';
  const cost =
    KEY_COST[key] +
    Math.abs(tempo) * 0.6 +
    (Math.abs(tempo) > LIMIT_TEMPO ? 20 : 0) +
    (distance ?? 0.3) * 4 +
    Math.abs(energyOf(to) - wantedEnergy) * 1.3 +
    (to.energy == null ? 1 : 0);
  return { key, tempo, sound, good: key !== 'key clash' && Math.abs(tempo) <= MAX_TEMPO, cost };
}

export function describeFit(f: Fit): string {
  const size = Math.abs(f.tempo);
  const tempo = size < 0.05 ? 'same tempo' : `tempo ${f.tempo > 0 ? '+' : '−'}${size.toFixed(1)}%`;
  return `${f.key}, ${tempo}, ${f.sound}`;
}

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Two files of the same recording have the same full name. */
export const fullName = (t: Track) => letters(`${t.artist} ${t.title}`);

/** The song without its version, so that a radio edit and a remix count as the same song. */
export function songName(t: Track): string {
  const artist = t.artist.split(/,|&|\bx\b|\bft\b|\bfeat\b|\bvs\b/i)[0];
  const title = t.title.split(/[([]| - /)[0];
  return letters(`${artist} ${title.trim() || t.title}`);
}

const COPY_SECONDS = 2;

/** Of each group of file copies, only one track stays: the one in `keep`, else one with a file, else one that VirtualDJ knows. */
export function withoutCopies(tracks: Track[], keep: ReadonlySet<TrackId>): Track[] {
  const rank = (t: Track) => (keep.has(t.id) ? 4 : 0) + (t.missing ? 0 : 2) + (t.inVirtualDj ? 1 : 0);
  const best = new Map<string, Track>();
  const nameOf = (t: Track) => `${fullName(t) || t.id} ${Math.round(t.duration / COPY_SECONDS)}`;
  for (const track of tracks) {
    const name = nameOf(track);
    const other = best.get(name);
    if (!other || rank(track) > rank(other)) best.set(name, track);
  }
  return tracks.filter((t) => keep.has(t.id) || best.get(nameOf(t)) === t);
}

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

/** Energy goal for each place in a set of `count` tracks: a slow rise, a peak at three quarters, a soft landing. */
export function energyCurve(count: number): number[] {
  return Array.from({ length: count }, (_, i) => {
    const p = count === 1 ? 1 : i / (count - 1);
    return Math.round(p <= 0.75 ? 4 + 4.5 * (p / 0.75) : 8.5 - 2.5 * ((p - 0.75) / 0.25));
  });
}

/** The phase of the track at place `i`, when the phases get equal parts of the set. */
export const phaseAt = (phases: string[], i: number, count: number) => phases[Math.floor((i / count) * phases.length)] ?? '';

/** A first set from the pool: start calm, if possible with a known key and energy, then follow the best fit along the energy curve. */
export function draftSet(pool: Track[], phases: string[], count: number): { id: TrackId; phase: string }[] {
  const goals = energyCurve(count);
  const distance = (t: Track) => Math.abs(energyOf(t) - goals[0]) + (t.energy == null || !t.key ? 10 : 0);
  const start = pool
    .filter((t) => !t.missing)
    .sort((a, b) => distance(a) - distance(b) || a.grid.bpm - b.grid.bpm || a.id.localeCompare(b.id))[0];
  if (!start || !count) return [];
  const picked = [start];
  while (picked.length < count) {
    const next = suggest(picked[picked.length - 1], pool, picked, goals[picked.length], 1)[0];
    if (!next) break;
    picked.push(next.track);
  }
  return picked.map((t, i) => ({ id: t.id, phase: phaseAt(phases, i, picked.length) }));
}
