import { IconChevronDown, IconChevronRight, IconPlus, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import type { Track, TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { act } from '../../store';
import { Numbers } from './Numbers';
import { listOf, m } from '../../words';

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
          <small className="cut">{open ? m.build_crate_count({ count: songs.length }) : m.build_crate_titles({ count: songs.length, titles: listOf(songs.map((s) => s.track?.title ?? m.build_not_in_library())) })}</small>
        </button>
        {open && (
          <ul aria-label={m.build_crate_of_phase({ phase })}>
            {songs.map(({ id, track }) => (
              <li key={id} data-focus={focus === id || undefined}>
                <button className="quiet aside-song" onClick={() => onSong(id)}>
                  {track ? <Cover id={id} size={32} /> : <span />}
                  <span className="cut">{track?.title ?? m.build_track_not_in_library()} <small>{track?.artist}</small></span>
                  <span className="aside-numbers">{track && <Numbers track={track} />}</span>
                </button>
                <button className="quiet icon" onClick={() => act({ type: 'aside', ids: [id], aside: false })} aria-label={track ? m.build_move_named_into_set({ title: track.title }) : m.build_move_into_set()} title={m.build_move_into_set()}><IconPlus size={18} stroke={1.75} /></button>
                <button className="quiet icon" onClick={() => act({ type: 'remove', ids: [id] })} aria-label={track ? m.explore_remove_title({ title: track.title }) : m.build_remove_from_set()} title={m.build_remove_from_set()}><IconX size={18} stroke={1.75} /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
