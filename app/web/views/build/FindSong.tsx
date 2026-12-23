import { IconPlus, IconSearch } from '@tabler/icons-react';
import { useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { isForView } from '../../focus';
import { useStore } from '../../store';
import { findSongs } from './find';
import './FindSong.css';
import { Numbers } from './Numbers';
import { m } from '../../words';

const SHOWN = 8;

interface FindSongProps {
  inSet: ReadonlySet<TrackId>;
  /** The person chose a song. When it is not in the set, they want it there. */
  onSong: (id: TrackId, isNew: boolean) => void;
}

/** Finds a song of the set, or adds one from the library. The key / goes here. */
export function FindSong({ inSet, onSong }: FindSongProps) {
  const tracks = useStore((s) => s.tracks);
  const [text, setText] = useState('');
  const [at, setAt] = useState(0);
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const wanted = useDeferredValue(text);
  const found = useMemo(() => findSongs(wanted, tracks, inSet, SHOWN), [wanted, tracks, inSet]);
  const isOpen = open && wanted.trim() !== '';

  const choose = (id: TrackId | undefined) => {
    if (!id) return;
    setText('');
    setOpen(false);
    field.current?.blur();
    onSong(id, !inSet.has(id));
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && found.length) setAt((at + step + found.length) % found.length);
    else if (event.key === 'Enter') choose(found[at]?.id);
    else if (event.key === 'Escape') {
      setText('');
      field.current?.blur();
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };
  const onSlash = useEffectEvent((event: globalThis.KeyboardEvent) => {
    if (event.key !== '/' || !isForView(event)) return;
    event.preventDefault();
    field.current?.focus();
  });
  useEffect(() => {
    const listen = (event: globalThis.KeyboardEvent) => onSlash(event);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, []);

  return (
    <div className="find" onBlur={(event) => !event.currentTarget.contains(event.relatedTarget) && setOpen(false)}>
      <IconSearch size={18} stroke={1.75} aria-hidden />
      <input
        ref={field}
        type="search"
        role="combobox"
        aria-expanded={isOpen}
        aria-controls="find-list"
        aria-activedescendant={isOpen && found[at] ? `find-${found[at].id}` : undefined}
        aria-label={m.build_find_track()}
        placeholder={m.build_find_track()}
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(event) => {
          setText(event.target.value);
          setAt(0);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {isOpen && (
        <ul id="find-list" role="listbox" aria-label={m.explore_tracks()}>
          {found.map((track, i) => (
            <li key={track.id} id={`find-${track.id}`} role="option" aria-selected={i === at} onPointerDown={(event) => event.preventDefault()} onClick={() => choose(track.id)}>
              <Cover id={track.id} size={36} />
              <span className="find-name">
                <strong className="cut">{track.title}</strong>
                <small className="cut">{track.artist}</small>
              </span>
              <span className="find-numbers"><Numbers track={track} /></span>
              {inSet.has(track.id) ? <small>{m.explore_in_set()}</small> : <IconPlus size={18} stroke={1.75} aria-label={m.explore_add_to_set()} />}
            </li>
          ))}
          {!found.length && <li className="dim">{m.explore_no_match()}</li>}
        </ul>
      )}
    </div>
  );
}
