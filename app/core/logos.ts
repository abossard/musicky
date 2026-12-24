import { learnNames, splitArtists, artistKey } from './names';
import { identityOf } from './songs';
import type { Track } from './types';

/* Shops put their logo into files as the picture. It says nothing about the song. */

/** A picture on songs of this many different artists is a logo. */
const ARTISTS = 4;
/** On a collection, one picture is right for many artists. But no collection has as many as this. */
const ARTISTS_ON_ALBUM = 30;

/** The pictures that are on songs of many different artists. `Track.cover` names a picture. */
export function logosIn(tracks: readonly Track[]): Set<string> {
  const uses = new Map<string, Track[]>();
  for (const track of tracks) if (track.cover) uses.set(track.cover, [...(uses.get(track.cover) ?? []), track]);
  const known = learnNames(tracks.map((t) => t.artist));
  const isLogo = (songs: Track[]) => {
    const artists = new Set(songs.map((t) => artistKey(splitArtists(t.artist, known).find((part) => part.role)?.text ?? '')));
    if (artists.size < ARTISTS || new Set(songs.map(identityOf)).size < ARTISTS) return false;
    const [album] = songs.map((t) => t.release?.album);
    return !album || artists.size >= ARTISTS_ON_ALBUM || songs.some((t) => t.release?.album !== album);
  };
  return new Set([...uses].filter(([, songs]) => songs.length >= ARTISTS && isLogo(songs)).map(([cover]) => cover));
}
