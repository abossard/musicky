import { IconChevronRight } from '@tabler/icons-react';
import { useDeferredValue } from 'react';
import type { Artist } from '../../core/artists';
import { count } from '../../core/session';
import { withoutCopies } from '../../core/songs';
import './ArtistHits.css';
import { openArtist } from './open';
import { useArtists } from './useArtists';

const MOST = 3;

/** The artists that match the search. A click opens the page. */
export function ArtistHits({ text }: { text: string }) {
  const found = useArtists().search(useDeferredValue(text), MOST);
  const files = (artist: Artist) => withoutCopies(artist.songs.map((song) => song.track), new Set()).length;
  if (!found.length) return null;
  return (
    <ul className="artist-hits" aria-label="Artists that match">
      {found.map((artist) => (
        <li key={artist.key}>
          <button onClick={() => openArtist(artist.name)}>
            <span className="cut">{artist.name}</span> <small>{count(files(artist), 'track')}</small> <IconChevronRight size={16} stroke={1.75} />
          </button>
        </li>
      ))}
    </ul>
  );
}
