import type { Track, TrackId } from './types';

/* Which files are one track. A version, a remix or a different length is a different track. */

/**
 * Two files are copies of one track only when this is the same for both: their sound, and all that the file says about the track.
 * The hashtags are not part of it: a track that gets a tag would show its copy. A file whose sound Musicky cannot read is never a copy.
 */
export const identityOf = (t: Track): string => (t.sound ? JSON.stringify([t.sound, t.artist, t.title, t.duration, t.release, t.genres, t.key, t.energy, t.cover]) : t.id);

/** The first tracks of a list, without a track that is in use. Of the copies of a track, only one comes. */
export function firstOfEach<T extends { track: Track }>(list: Iterable<T>, used: Iterable<Track>, count: number): T[] {
  const taken = new Set(Array.from(used, identityOf));
  const found: T[] = [];
  for (const item of list) {
    if (found.length === count) break;
    const identity = identityOf(item.track);
    if (taken.has(identity)) continue;
    taken.add(identity);
    found.push(item);
  }
  return found;
}

/** Of each group of file copies, only one track stays: the one in `keep`, else one with a file, else one with tags, else one that VirtualDJ knows. */
export function withoutCopies(tracks: Track[], keep: ReadonlySet<TrackId>): Track[] {
  const rank = (t: Track) => (keep.has(t.id) ? 8 : 0) + (t.missing ? 0 : 4) + (t.tags?.length ? 2 : 0) + (t.inVirtualDj ? 1 : 0);
  const best = new Map<string, Track>();
  for (const track of tracks) {
    const identity = identityOf(track);
    const other = best.get(identity);
    if (!other || rank(track) > rank(other)) best.set(identity, track);
  }
  return tracks.filter((t) => keep.has(t.id) || best.get(identityOf(t)) === t);
}
