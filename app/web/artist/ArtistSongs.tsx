import { IconCheck, IconPlayerPlayFilled, IconPlayerStopFilled, IconPlus } from '@tabler/icons-react';
import type { Artist } from '../../core/artists';
import type { Role } from '../../core/names';
import type { Track } from '../../core/types';
import { Cover } from '../Cover';
import { usePlaying } from '../player';
import { act, useStore } from '../store';
import { addTracks, press } from '../views/explore/actions';
import { ArtistNames } from './ArtistNames';
import { bpmText, m } from '../words';

type Song = Artist['songs'][number];

const newestFirst = (a: Song, b: Song) => (b.track.release?.year ?? 0) - (a.track.release?.year ?? 0) || a.track.title.localeCompare(b.track.title);
const PARTS: { title: () => string; roles: Role[] }[] = [
  { title: m.explore_tracks, roles: ['artist'] },
  { title: m.artist_part_guest, roles: ['guest'] },
  { title: m.artist_part_remixer, roles: ['remixer'] },
];

/** All tracks of the artist, by what the artist did for them. */
export function ArtistSongs({ artist, songs }: { artist: Artist; songs: Song[] }) {
  return PARTS.map(({ title, roles }) => {
    const part = songs.filter((song) => roles.includes(song.role)).sort(newestFirst);
    if (!part.length) return null;
    return (
      <section key={roles[0]}>
        <h3>{title()} <small>{part.length}</small></h3>
        <ul>{part.map(({ track }) => <Row key={track.id} track={track} isAlone={track.artist === artist.name} />)}</ul>
      </section>
    );
  });
}

function Row({ track, isAlone }: { track: Track; isAlone: boolean }) {
  const { playing, id } = usePlaying();
  const inSet = useStore((s) => s.session.state.set.some((item) => item.id === track.id));
  const sounds = playing && id === track.id;
  const release = [track.release?.label, track.release?.year].filter(Boolean).join(', ');
  return (
    <li className="artist-song" data-sounds={sounds || undefined} data-missing={track.missing || undefined} onClick={() => press(track)}>
      <button className="artist-song-play" aria-label={sounds ? m.artist_stop_title({ title: track.title }) : m.artist_play_drop_of({ title: track.title })}>
        <Cover id={track.id} size={44} />
        <span>{sounds ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}</span>
      </button>
      <span className="artist-song-name">
        <span className="cut" title={track.title}>{track.title}</span>
        <small className="cut">
          {track.missing && <>{m.explore_file_missing()} </>}
          {!isAlone && <ArtistNames track={track} inList />}
          {!isAlone && release && <> · </>}
          {release || (isAlone && (track.genres?.[0] ?? ''))}
        </small>
      </span>
      <span className="artist-song-numbers">
        <span>{bpmText(track)}</span>
        <small>{track.key ?? m.core_unknown_key()}</small>
      </span>
      <button
        className={inSet ? 'quiet icon is-in-set' : 'quiet icon'}
        aria-label={inSet ? m.explore_remove_title({ title: track.title }) : m.explore_add_title({ title: track.title })}
        title={inSet ? m.explore_in_set_remove() : m.explore_add_to_set()}
        onClick={(event) => {
          event.stopPropagation(); // The row plays the track.
          if (inSet) act({ type: 'remove', ids: [track.id] });
          else addTracks([track]);
        }}
      >
        {inSet ? <IconCheck size={18} stroke={2.25} /> : <IconPlus size={18} stroke={1.75} />}
      </button>
    </li>
  );
}
