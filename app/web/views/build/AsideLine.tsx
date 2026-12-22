import { IconChevronDown, IconChevronRight, IconPlus, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../../core/session';
import type { Track, TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { act } from '../../store';
import { Numbers } from './Numbers';

interface AsideLineProps {
  phase: string;
  songs: { id: TrackId; track: Track | undefined }[];
  focus: TrackId | null;
  onSong: (id: TrackId) => void;
}

/** The songs of a phase that are not on the route. One quiet line, until the person opens it. */
export function AsideLine({ phase, songs, focus, onSong }: AsideLineProps) {
  const [open, setOpen] = useState(false);
  const Icon = open ? IconChevronDown : IconChevronRight;
  return (
    <div role="row" className="aside">
      <div role="gridcell">
        <button className="quiet aside-line" aria-expanded={open} onClick={() => setOpen(!open)}>
          <Icon size={16} stroke={1.75} />
          <small className="cut">{count(songs.length, 'song')} aside{!open && `: ${songs.map((s) => s.track?.title ?? 'not in the library').join(', ')}`}</small>
        </button>
        {open && (
          <ul aria-label={`Songs aside in ${phase}`}>
            {songs.map(({ id, track }) => (
              <li key={id} data-focus={focus === id || undefined}>
                <button className="quiet aside-song" onClick={() => onSong(id)}>
                  {track ? <Cover id={id} size={32} /> : <span />}
                  <span className="cut">{track?.title ?? 'This song is not in the library'} <small>{track?.artist}</small></span>
                  <span className="aside-numbers">{track && <Numbers track={track} />}</span>
                </button>
                <button className="quiet icon" onClick={() => act({ type: 'aside', ids: [id], aside: false })} aria-label={`Put ${track?.title ?? 'the song'} on the route`} title="Put on the route"><IconPlus size={18} stroke={1.75} /></button>
                <button className="quiet icon" onClick={() => act({ type: 'remove', ids: [id] })} aria-label={`Remove ${track?.title ?? 'the song'} from the set`} title="Remove from the set"><IconX size={18} stroke={1.75} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
