import type { Track, TrackId } from './types';

/* Which files are the same song. */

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
