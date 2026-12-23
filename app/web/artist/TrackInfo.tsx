import type { ReactNode } from 'react';
import type { TrackId } from '../../core/types';
import { act, useStore } from '../store';
import { Rich } from '../Rich';
import { openArtist } from './open';
import './TrackInfo.css';
import { listOf, m } from '../words';

/** What the file and the internet say about the release of a track. Nothing when both say nothing. */
export function TrackInfo({ id }: { id: TrackId }) {
  const track = useStore((s) => s.byId.get(id));
  if (!track) return null;
  const { release = {}, genres = [], artwork } = track;
  const facts: [string, ReactNode][] = [
    [m.artist_info_album(), release.album],
    [m.artist_info_label(), release.label],
    [m.artist_info_year(), release.year],
    [m.artist_info_genre(), listOf(genres)],
    [m.artist_info_remixer(), release.remixer && <button className="artist-name" onClick={() => openArtist(release.remixer!)}>{release.remixer}</button>],
    ['ISRC', release.isrc],
    [m.artist_info_artwork(), artwork && <Picture id={id} />],
  ];
  const known = facts.filter(([, value]) => value);
  if (!known.length) return <small className="track-info">{m.artist_info_none()}</small>;
  return (
    <dl className="track-info">
      {known.map(([name, value]) => {
        const title = typeof value === 'string' ? value : undefined;
        return (
          <div key={name}>
            <dt>{name}</dt>
            <dd title={title}>{value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Where the picture is from, and the way to the other one. */
function Picture({ id }: { id: TrackId }) {
  const { artwork, cover } = useStore((s) => s.byId.get(id))!;
  const { source, link, same, version, file } = artwork!;
  const isArtwork = cover === version;
  const show = (from: 'file' | 'artwork') => act({ type: 'cover', ids: [id], from });
  if (!isArtwork)
    return <Rich text={m.artist_artwork_from_file({ source })} parts={{ use: (inside) => <button className="track-info-act" onClick={() => show('artwork')}>{inside}</button> }} />;
  return (
    <>
      <Rich text={m.artist_artwork_from_online({ source, same })} parts={{ a: (inside) => <a href={link} target="_blank" rel="noreferrer" title={m.artist_open_page({ source })}>{inside}</a> }} />{' '}
      <button className="track-info-act" onClick={() => show('file')}>{file ? m.artist_artwork_use_file() : m.artist_artwork_none()}</button>
    </>
  );
}
