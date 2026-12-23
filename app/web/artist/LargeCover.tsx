import { useEffect, useState } from 'react';
import type { TrackId } from '../../core/types';
import { largeCoverUrl } from '../api';
import { Dialog } from '../Dialog';
import { useStore } from '../store';
import './LargeCover.css';
import { ArtistNames } from './ArtistNames';
import { onCover } from './open';
import { TrackInfo } from './TrackInfo';
import { m } from '../words';

/** The picture of a track in its full size, after a click on a cover. */
export function LargeCover() {
  const [id, setId] = useState<TrackId | null>(null);
  const track = useStore((s) => (id ? s.byId.get(id) : undefined));
  useEffect(() => onCover(setId), []);
  if (!track) return null;
  const close = () => setId(null);
  return (
    <Dialog title={track.title} onClose={close}>
      <div className="large-cover">
        {track.cover ? <img key={track.cover} src={largeCoverUrl(track.id, track.cover)} alt={m.artist_cover_alt({ title: track.title })} onClick={close} /> : <p className="dim">{m.artist_no_cover()}</p>}
        <p className="dim" onClick={(event) => (event.target as Element).closest('button') && close()}><ArtistNames track={track} /></p>
        <TrackInfo id={track.id} />
      </div>
    </Dialog>
  );
}
