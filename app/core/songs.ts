import type { Track, TrackId } from './types';

/* Which files are the same song. */

const letters = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Two files of the same recording have the same full name. */
export const fullName = (t: Track) => letters(`${t.artist} ${t.title}`);

/** The song without its version, once with each artist of the track, because files have the artists in a different order. */
function songNames(t: Track): string[] {
  const title = t.title.split(/[([]| - /)[0].trim() || t.title;
  return t.artist.split(/,|&|\bx\b|\bft\b|\bfeat\b|\bvs\b/i).map((artist) => letters(`${artist} ${title}`));
}
/** The song with its first artist, so that a radio edit and a remix count as the same song. */
export const songName = (t: Track): string => songNames(t)[0];

/** The first tracks of a list, without a song that is in use. A song with two versions comes one time. Two songs with one title and one artist in common are one song. */
export function firstSongs<T extends { track: Track }>(list: Iterable<T>, used: Iterable<Track>, count: number): T[] {
  const names = new Set(Array.from(used).flatMap(songNames));
  const found: T[] = [];
  for (const item of list) {
    if (found.length === count) break;
    const own = songNames(item.track);
    if (own.some((name) => names.has(name))) continue;
    own.forEach((name) => names.add(name));
    found.push(item);
  }
  return found;
}

const COPY_SECONDS = 2;

/** Copies of one file have the same name and the same length. */
export const copyName = (t: Track) => `${fullName(t) || t.id} ${Math.round(t.duration / COPY_SECONDS)}`;

/** Of each group of file copies, only one track stays: the one in `keep`, else one with a file, else one that VirtualDJ knows. */
export function withoutCopies(tracks: Track[], keep: ReadonlySet<TrackId>): Track[] {
  const rank = (t: Track) => (keep.has(t.id) ? 4 : 0) + (t.missing ? 0 : 2) + (t.inVirtualDj ? 1 : 0);
  const best = new Map<string, Track>();
  for (const track of tracks) {
    const name = copyName(track);
    const other = best.get(name);
    if (!other || rank(track) > rank(other)) best.set(name, track);
  }
  return tracks.filter((t) => keep.has(t.id) || best.get(copyName(t)) === t);
}
