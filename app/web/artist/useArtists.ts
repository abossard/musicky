import { indexArtists, type Artists } from '../../core/artists';
import type { Track } from '../../core/types';
import { useStore } from '../store';

/** The names come from the files, so an edit of the person does not change them, and one index is enough for all parts of the screen. */
let last: { tracks: Track[]; artists: Artists } | null = null;
function artistsIn(tracks: Track[]): Artists {
  if (last?.tracks !== tracks) last = { tracks, artists: indexArtists(tracks) };
  return last.artists;
}

export const useArtists = () => artistsIn(useStore((s) => s.library.tracks));
