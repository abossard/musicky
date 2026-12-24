import { identityOf } from '../../../core/songs';
import type { Track } from '../../../core/types';

/**
 * A mixed order to preview many tracks: one file of each track, and tracks that follow each other are far apart on the sound map.
 * The order by name says nothing about the sound, and it puts all versions of a song together.
 */
export function mixedOrder(tracks: readonly Track[]): Track[] {
  const songs = new Map<string, Track>();
  for (const track of tracks) if (!songs.has(identityOf(track))) songs.set(identityOf(track), track);
  // Songs without a place come last on the way across the map.
  const across = [...songs.values()].sort((a, b) => (a.x ?? 2) - (b.x ?? 2) || (a.y ?? 2) - (b.y ?? 2));
  const half = Math.ceil(across.length / 2);
  return across.map((_, i) => across[(i % 2) * half + Math.floor(i / 2)]);
}
