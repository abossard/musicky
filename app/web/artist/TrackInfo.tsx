import type { ReactNode } from 'react';
import type { TrackId } from '../../core/types';
import { act, useStore } from '../store';
import { openArtist } from './open';
import './TrackInfo.css';

const SAME = { recording: 'the same recording', song: 'a different version of this song' };

/** What the file and the internet say about the release of a track. Nothing when both say nothing. */
export function TrackInfo({ id }: { id: TrackId }) {
  const track = useStore((s) => s.byId.get(id));
  if (!track) return null;
  const { release = {}, genres = [], artwork } = track;
  const facts: [string, ReactNode][] = [
    ['Album', release.album],
    ['Label', release.label],
    ['Year', release.year],
    ['Genre', genres.join(', ')],
    ['Remixer', release.remixer && <button className="artist-name" onClick={() => openArtist(release.remixer!)}>{release.remixer}</button>],
    ['ISRC', release.isrc],
    ['Picture', artwork && <Picture id={id} />],
  ];
  const known = facts.filter(([, value]) => value);
  if (!known.length) return <small className="track-info">The file says nothing about the album, the label or the year.</small>;
  return (
    <dl className="track-info">
      {known.map(([name, value]) => (
        <div key={name}>
          <dt>{name}</dt>
          <dd title={typeof value === 'string' ? value : undefined}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Where the picture is from, and the way to the other one. */
function Picture({ id }: { id: TrackId }) {
  const { artwork, cover } = useStore((s) => s.byId.get(id))!;
  const { source, link, same, version, file } = artwork!;
  const isArtwork = cover === version;
  const show = (from: 'file' | 'artwork') => act({ type: 'cover', ids: [id], from });
  if (!isArtwork) return <>from the file <button className="track-info-act" onClick={() => show('artwork')}>Use the one from {source}</button></>;
  return (
    <>
      from <a href={link} target="_blank" rel="noreferrer" title={`Open the page at ${source}`}>{source}</a>, {SAME[same]}{' '}
      <button className="track-info-act" onClick={() => show('file')}>{file ? 'Use the one in the file' : 'Show no picture'}</button>
    </>
  );
}
