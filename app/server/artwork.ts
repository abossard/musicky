import { createHash } from 'node:crypto';
import { artistKey, plain } from '../core/names';
import { logosIn } from '../core/logos';
import type { Track } from '../core/types';
import { findSong, type FoundSong } from './deezer';
import type { Online } from './online';

/** What Deezer knows about the songs of the library, and the real artwork for the files that have only a logo. */
export interface ArtworkStore {
  /** The same tracks. A file with a logo or without a picture gets the real artwork, as far as Musicky knows it. The file itself does not change. */
  apply(tracks: Track[]): Track[];
  /** Ask for the songs that need it and have no answer yet. `onNews` tells how many are open and how many have artwork now. False: no answer came, so try again later. */
  search(tracks: Track[], onNews: (open: number, found: number) => void): Promise<boolean>;
  /** What Deezer says about this song. */
  about(track: Track): Promise<FoundSong | null | undefined>;
  /** The picture of `track.artwork`. */
  picture(track: Track): Promise<Buffer | null>;
}

const songOf = ({ artist, title, duration, release }: Track) => ({ artist, title, duration, isrc: release?.isrc });
/** A song with a corrected tag is a new question. */
const keyOf = (track: Track) => track.release?.isrc ?? `${artistKey(track.artist)} ${plain(track.title)} ${Math.round(track.duration)}`;
export const versionOf = (address: string) => createHash('sha1').update(address).digest('hex').slice(0, 12);

export function createArtwork(online: Online): ArtworkStore {
  const known = (track: Track) => online.known<FoundSong>('deezer', keyOf(track));
  const about = (track: Track) => online.ask('deezer', keyOf(track), (ask) => findSong(ask, songOf(track)));

  function needing(tracks: Track[]): Track[] {
    const logos = logosIn(tracks);
    return tracks.filter((t) => !t.cover || logos.has(t.cover));
  }

  function withArtwork(track: Track): Track {
    const found = known(track);
    if (!found?.cover) return track;
    const version = versionOf(found.cover);
    return { ...track, cover: version, artwork: { version, file: track.cover, source: 'Deezer', link: found.link, same: found.same } };
  }

  return {
    apply(tracks) {
      const open = new Set(needing(tracks));
      return tracks.map((track) => (open.has(track) ? withArtwork(track) : track));
    },
    async search(tracks, onNews) {
      // The tracks of the library have their artwork already, so only the ones without it are open.
      const open = [...new Map(needing(tracks).filter((t) => !t.artwork && known(t) === undefined).map((t) => [keyOf(t), t])).values()];
      let found = 0;
      onNews(open.length, 0);
      for (const [i, track] of open.entries()) {
        const answer = await about(track);
        if (answer === undefined) {
          onNews(0, found);
          return false;
        }
        if (answer?.cover) {
          found++;
          await online.picture(answer.cover); // So it is there when the person sees the song.
        }
        onNews(open.length - i - 1, found);
      }
      return true;
    },
    about,
    async picture(track) {
      const address = known(track)?.cover;
      return address ? online.picture(address) : null;
    },
  };
}
