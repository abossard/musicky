import type { Track, TrackId } from './types';

/* Most energy tags are 6 or 7. The measured power puts the songs with the same tag in an order. */

/** A track with this power has the tag 7 most of the time. Three dB more are one step more. */
const POWER_OF_7 = 0;
const STEP = 3;
const MIDDLE = 6;

const clamp = (n: number) => Math.max(1, Math.min(10, n));

/** How strong a song is, 1 to 10, from its tag and its sound. A value that is missing does not count. */
export function strengthOf({ energy, power }: Pick<Track, 'energy' | 'power'>): number {
  const measured = power == null ? null : clamp(7 + (power - POWER_OF_7) / STEP);
  return energy == null ? (measured ?? MIDDLE) : measured == null ? energy : (energy + measured) / 2;
}

/**
 * The place of each song between the calmest one (1) and the strongest one (10) of these songs, at equal distances.
 * So an energy line has an effect in each set, also when all songs have nearly the same energy.
 */
export function energyPlaces(tracks: Track[]): Map<TrackId, number> {
  const order = tracks.map((track) => ({ id: track.id, strength: strengthOf(track) })).sort((a, b) => a.strength - b.strength);
  const places = new Map<TrackId, number>();
  for (let first = 0; first < order.length; ) {
    let end = first;
    while (end < order.length && order[end].strength === order[first].strength) end++;
    // Songs with the same strength share the middle of their places.
    const place = order.length < 2 ? (1 + 10) / 2 : 1 + (9 * ((first + end - 1) / 2)) / (order.length - 1);
    for (; first < end; first++) places.set(order[first].id, place);
  }
  return places;
}

/** The energy goal at a part of the route, from 0 to 1. The points of the line have equal distances. */
export function goalAt(line: number[], part: number): number {
  const at = Math.max(0, Math.min(1, part)) * (line.length - 1);
  const left = Math.min(line.length - 2, Math.floor(at));
  return line.length < 2 ? (line[0] ?? MIDDLE) : line[left] + (at - left) * (line[left + 1] - line[left]);
}
