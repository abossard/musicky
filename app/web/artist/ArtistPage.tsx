import { IconArrowLeft, IconMap2, IconPlayerPlayFilled, IconPlayerStopFilled, IconPlus, IconX } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyPress, type ReactNode } from 'react';
import { summaryOf, type Artist, type Artists, type ArtistSummary, type Counted } from '../../core/artists';
import { keyColour } from '../../core/key';
import { splitArtists } from '../../core/names';
import { withoutCopies } from '../../core/songs';
import type { ArtistInfo, Track } from '../../core/types';
import { artistUrl } from '../api';
import { Cover } from '../Cover';
import { player, usePlaying } from '../player';
import { Rich } from '../Rich';
import { useStore } from '../store';
import { addTracks, playDrops } from '../views/explore/actions';
import { showArtist } from '../views/explore/useSearch';
import './ArtistPage.css';
import { ArtistSongs } from './ArtistSongs';
import { Online } from './Online';
import { onArtist, openArtist } from './open';
import { useArtistInfo } from './useArtistInfo';
import { useArtists } from './useArtists';
import { m } from '../words';

const ICON = { size: 18, stroke: 1.75 };

/** The page of an artist, beside the view and above the deck, so the sound and the set stay in reach. `openArtist` opens it. */
export function ArtistPage() {
  const artists = useArtists();
  /** The artists that the person looked at. The last one shows. */
  const [trail, setTrail] = useState<string[]>([]);
  useEffect(() => onArtist((name) => setTrail((old) => (old[old.length - 1] === name ? old : [...old, name]))), []);
  const name = trail[trail.length - 1];
  if (!name) return null;
  // A caller can also send the full line of artists.
  const artist = artists.find(name) ?? artists.find(splitArtists(name)[0]?.text ?? '');
  return (
    <Panel label={artist?.name ?? name} shows={name} onBack={trail.length > 1 ? () => setTrail(trail.slice(0, -1)) : null} onClose={() => setTrail([])}>
      {artist ? <Page key={artist.key} artist={artist} artists={artists} onClose={() => setTrail([])} /> : <p>{m.artist_not_in_library({ name })}</p>}
    </Panel>
  );
}

interface PanelProps {
  label: string;
  /** Changes with the content. Then the panel starts at its top again. */
  shows: string;
  onBack: (() => void) | null;
  onClose(): void;
  children: ReactNode;
}

function Panel({ label, shows, onBack, onClose, children }: PanelProps) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const before = document.activeElement;
    return () => void (before instanceof HTMLElement && before.isConnected && before.focus({ preventScroll: true }));
  }, []);
  useEffect(() => {
    ref.current!.focus({ preventScroll: true });
    ref.current!.scrollTop = 0;
  }, [shows]);

  const close = useRef(onClose);
  useEffect(() => void (close.current = onClose));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || document.querySelector('dialog[open], :popover-open')) return;
      event.stopPropagation(); // In the view behind, this key clears the choice.
      close.current();
    };
    addEventListener('keydown', onKey, { capture: true });
    return () => removeEventListener('keydown', onKey, { capture: true });
  }, []);

  /** The arrow keys go through the tracks here, and not through the list behind. */
  const onKeyDown = (event: KeyPress) => {
    if (!['ArrowUp', 'ArrowDown', 'Enter'].includes(event.key)) return;
    event.stopPropagation();
    if (event.key === 'Enter') return;
    event.preventDefault();
    const rows = [...ref.current!.querySelectorAll<HTMLElement>('.artist-song-play')];
    const at = rows.indexOf(document.activeElement as HTMLElement);
    rows[Math.max(0, Math.min(rows.length - 1, at + (event.key === 'ArrowDown' ? 1 : -1)))]?.focus();
  };

  return (
    <section ref={ref} className="artist-page scroll" role="dialog" aria-label={label} tabIndex={-1} onKeyDown={onKeyDown}>
      <div className="artist-top">
        {onBack && <button className="quiet icon artist-back" aria-label={m.artist_back()} title={m.artist_back()} onClick={onBack}><IconArrowLeft {...ICON} /></button>}
        <span className="artist-top-name cut" aria-hidden="true">{label}</span>
        <button className="quiet icon push" aria-label={m.app_close()} title={m.app_close()} onClick={onClose}><IconX {...ICON} /></button>
      </div>
      {children}
    </section>
  );
}

function Page({ artist, artists, onClose }: { artist: Artist; artists: Artists; onClose(): void }) {
  const byId = useStore((s) => s.byId);
  const set = useStore((s) => s.session.state.set);
  const playing = usePlaying();
  const answer = useArtistInfo(artist.name);
  const info = answer.is === 'known' ? answer.info : null;

  /** Each song file only once, as the person sees it. */
  const songs = useMemo(() => {
    const inSet = new Set(set.map((item) => item.id));
    const kept = new Set(withoutCopies(artist.songs.map((song) => song.track), inSet).map((t) => t.id));
    return artist.songs.filter((song) => kept.has(song.track.id)).map((song) => ({ ...song, track: byId.get(song.track.id) ?? song.track }));
  }, [artist, set, byId]);
  const summary = useMemo(() => summaryOf({ ...artist, songs }, artists), [artist, artists, songs]);
  const tracks = songs.map((song) => song.track);
  const ids = new Set(tracks.map((t) => t.id));
  const fresh = tracks.filter((t) => !set.some((item) => item.id === t.id));
  const drops = playing.playing && playing.mode === 'drops' && playing.id != null && ids.has(playing.id);
  const playable = tracks.filter((t) => !t.missing);

  return (
    <>
      <header className="artist-head">
        <Portrait name={artist.name} info={info} tracks={tracks} waits={answer.is === 'asking'} />
        <div>
          <h2>{artist.name}</h2>
          <About info={info} />
          <p className="artist-numbers">{numbers(tracks, summary)}</p>
        </div>
      </header>
      <div className="row artist-actions">
        <button className="go" disabled={!playable.length} onClick={() => (drops ? player.stop() : playDrops(playable))}>
          {drops ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />} {drops ? m.explore_stop_drops() : m.explore_play_drops()}
        </button>
        <button disabled={!fresh.length} onClick={() => addTracks(fresh)}>{fresh.length ? <><IconPlus {...ICON} /> {m.explore_add_count({ count: fresh.length })}</> : m.explore_all_in_set()}</button>
        <button
          className="artist-map"
          title={m.artist_map_title()}
          onClick={() => {
            showArtist(artist.name);
            onClose();
          }}
        >
          <IconMap2 {...ICON} /> <span>{m.artist_map()}</span>
        </button>
      </div>
      {info?.text && <Text key={artist.key} {...info.text} />}
      <ArtistSongs artist={artist} songs={songs} />
      <Together artists={summary.together} />
      <Facts summary={summary} />
      <Online />
    </>
  );
}

/** The picture of the artist. Without one, the covers of the songs. */
function Portrait({ name, info, tracks, waits }: { name: string; info: ArtistInfo | null; tracks: Track[]; waits: boolean }) {
  const [failed, setFailed] = useState(false);
  const picture = info?.picture;
  if (picture && !failed)
    return (
      <a className="artist-portrait" href={picture.link} target="_blank" rel="noreferrer" title={m.artist_photo_title({ source: picture.source })}>
        <img src={artistUrl(name, 384, picture.version)} alt={name} onError={() => setFailed(true)} />
        <small>{picture.source}</small>
      </a>
    );
  return <CoverWall tracks={tracks} waits={waits} />;
}

function CoverWall({ tracks, waits }: { tracks: Track[]; waits: boolean }) {
  const covers = [...new Map(tracks.filter((t) => t.cover).map((t) => [t.cover, t.id])).values()];
  const shown = covers.length >= 4 ? covers.slice(0, 4) : covers.slice(0, 1);
  if (!shown.length && tracks[0]) shown.push(tracks[0].id);
  return (
    <div className="artist-portrait" data-waits={waits || undefined}>
      {shown.map((id) => <Cover key={id} id={id} size={shown.length === 4 ? 74 : 148} />)}
    </div>
  );
}

function About({ info }: { info: ArtistInfo | null }) {
  if (!info?.text?.about) return null;
  const { about, since } = info.text;
  if (!since) return <p>{about}</p>;
  const sentence = since.born ? m.artist_about_born : m.artist_about_since;
  return <p>{sentence({ about, year: since.year })}</p>;
}

function numbers(tracks: Track[], { bpm, years }: ArtistSummary): string {
  const range = (low: number, high: number) => (low === high ? `${low}` : m.artist_range({ low, high }));
  return [m.app_tracks({ count: tracks.length }), bpm && m.deck_bpm({ bpm: range(bpm.low, bpm.high) }), years && range(years.first, years.last)].filter(Boolean).join(' · ');
}

const LONG_TEXT = 230;

function Text({ text, source, link }: NonNullable<ArtistInfo['text']>) {
  const isLong = text.length > LONG_TEXT;
  const [open, setOpen] = useState(!isLong);
  return (
    <section className="artist-text">
      <p className={open ? undefined : 'short'}>{text}</p>
      <small>
        <Rich text={m.artist_from({ source })} parts={{ a: (inside) => <a href={link} target="_blank" rel="noreferrer">{inside}</a> }} />
        {isLong && <button className="track-info-act" onClick={() => setOpen(!open)}>{open ? m.artist_show_less() : m.artist_show_all()}</button>}
      </small>
    </section>
  );
}

const MOST_TOGETHER = 12;

function Together({ artists }: { artists: Counted[] }) {
  if (!artists.length) return null;
  return (
    <section>
      <h3>{m.artist_together()}</h3>
      <div className="row artist-chips">
        {artists.slice(0, MOST_TOGETHER).map(({ name, count: songs }) => (
          <button key={name} title={m.artist_together_count({ count: songs })} onClick={() => openArtist(name)}><span className="cut">{name}</span> {songs > 1 && <small>{songs}</small>}</button>
        ))}
      </div>
    </section>
  );
}

const MOST_KEYS = 6;
const MOST_WORDS = 5;

function Facts({ summary: { keys, genres, labels, albums } }: { summary: ArtistSummary }) {
  const words = (list: Counted[]) => {
    const more = list.length - MOST_WORDS;
    const names = list.slice(0, MOST_WORDS).map((entry) => entry.name).join(' · ');
    return more > 0 ? m.artist_and_more({ names, count: more }) : names;
  };
  const lists: [string, Counted[]][] = [[m.artist_genres(), genres], [m.artist_labels(), labels], [m.artist_albums(), albums]];
  return (
    <dl className="artist-facts">
      {keys.length > 0 && (
        <div>
          <dt>{m.artist_keys()}</dt>
          <dd className="row artist-keys">
            {keys.slice(0, MOST_KEYS).map(({ name, count: songs }) => (
              <span key={name} title={m.app_tracks({ count: songs })}><b style={{ background: keyColour(name) }}>{name}</b> {songs}</span>
            ))}
          </dd>
        </div>
      )}
      {lists.filter(([, list]) => list.length).map(([name, list]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd>{words(list)}</dd>
        </div>
      ))}
    </dl>
  );
}
