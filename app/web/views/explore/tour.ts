import { songName } from '../../../core/songs';
import type { GroupId, Track } from '../../../core/types';

/**
 * A mixed order to hear many tracks: one version of each song, and the sound groups take turns.
 * The order by name says nothing about the sound, and it puts all versions of a song together.
 */
export function mixedOrder(tracks: readonly Track[], random = Math.random): Track[] {
  const songs = new Map<string, Track>();
  const mixed = tracks.map((track) => ({ track, place: random() })).sort((a, b) => a.place - b.place);
  for (const { track } of mixed) if (!songs.has(songName(track))) songs.set(songName(track), track);
  const heard = new Map<GroupId | null, number>();
  const turns = [...songs.values()].map((track) => {
    const turn = heard.get(track.group) ?? 0;
    heard.set(track.group, turn + 1);
    return { track, turn };
  });
  return turns.sort((a, b) => a.turn - b.turn).map(({ track }) => track);
}
