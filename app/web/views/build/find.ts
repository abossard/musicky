import { bpmText } from '../../../core/bars';
import { withoutCopies } from '../../../core/songs';
import type { Track, TrackId } from '../../../core/types';

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const textOf = (t: Track) => plain(`${t.artist} ${t.title} ${t.key ?? ''} ${bpmText(t)} ${t.tags.join(' ')}`);

/** The songs with all the words, each song file only once: first the ones of the set, then the library. In both groups, a title that starts with the text is first. */
export function findSongs(text: string, tracks: Track[], inSet: ReadonlySet<TrackId>, most: number): Track[] {
  const words = plain(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const rank = (t: Track) => (inSet.has(t.id) ? 0 : 2) + (plain(t.title).startsWith(words[0]) ? 0 : 1);
  return withoutCopies(tracks, inSet)
    .filter((t) => (!t.missing || inSet.has(t.id)) && words.every((word) => textOf(t).includes(word)))
    .map((track) => ({ track, rank: rank(track) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, most)
    .map(({ track }) => track);
}
