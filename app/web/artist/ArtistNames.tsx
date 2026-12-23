import type { Track } from '../../core/types';
import './ArtistNames.css';
import { openArtist } from './open';
import { useArtists } from './useArtists';
import { m } from '../words';

/** The line of artists of a track. A click on a name opens the page of this artist. In a list, the Tab key goes past the names. */
export function ArtistNames({ track, inList = false }: { track: Track; inList?: boolean }) {
  const artists = useArtists();
  if (!track.artist) return m.artist_unknown();
  return artists.lineOf(track).map(({ text, role }, i) =>
    role ? (
      <button
        key={i}
        className="artist-name"
        tabIndex={inList ? -1 : undefined}
        title={m.artist_about({ name: text })}
        onClick={(event) => {
          event.stopPropagation(); // The row under the name plays the track.
          openArtist(text);
        }}
      >
        {text}
      </button>
    ) : (
      text
    ),
  );
}
