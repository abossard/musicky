import { IconCheck, IconPlayerPlayFilled, IconPlayerStopFilled, IconPlus } from '@tabler/icons-react';
import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { PadRow, Track, TrackId } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { Cover } from '../../Cover';
import { hasKeyFocus, isWriting } from '../../focus';
import { player, usePlaying } from '../../player';
import { act, load, useStore } from '../../store';
import { drawStrip } from '../../wave';
import { Chips } from './Chips';
import type { Sorted, Why } from './find';
import { lineStore, useLine } from './line';
import { watchLongPress } from './longPress';
import { VirtualList } from './VirtualList';
import { bpmText, m, textOf } from '../../words';

interface Props {
  found: Track[];
  why: Sorted['why'];
  /** The lines show the stars and the plays of VirtualDJ. */
  stats: boolean;
  /** Say which tracks have no place on the map. */
  notesUnplaced: boolean;
  selected: ReadonlySet<TrackId>;
  onSelect(ids: TrackId[]): void;
  /** Put the track into the choice, or take it out. */
  onChoose(id: TrackId): void;
  /** The person pressed the track to hear it. */
  onPress(track: Track): void;
  onAdd(tracks: Track[]): void;
  onPoint(track: TrackId | null): void;
  pad: PadRow[];
  /** While the pad is open: Up and Down play the new line at once. */
  onStep?(track: Track): void;
}

const ROW_HEIGHT = 58;
const ROW_HEIGHT_WITH_FIT = 80;
const KEY_REST = 110;
/** The track in the deck when this list was last in view. */
let lastCurrent: TrackId | null | undefined;
const rowId = (id: TrackId) => `track-${id}`;
const idUnder = (target: EventTarget | null) => (target as Element).closest<HTMLElement>('[data-track]')?.dataset.track;

/** The tracks as a list. The arrow keys work in the full view, not only when the list has the focus. */
export function Results({ found, why, stats, notesUnplaced, selected, onSelect, onChoose, onPress, onAdd, onPoint, pad, onStep }: Props) {
  const set = useStore((s) => s.session.state.set);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const height = why ? ROW_HEIGHT_WITH_FIT : ROW_HEIGHT;
  const place = (id: TrackId | null) => found.findIndex((t) => t.id === id);
  const placeOnScreen = (index: number) => (index < 0 ? null : { top: index * height, height });
  const [reveal, setReveal] = useState(() => (lastCurrent === undefined || current === lastCurrent ? null : placeOnScreen(place(current))));
  /** The row for the keys. It goes to the track in the deck, but it can be ahead while the person holds an arrow key. */
  const cursor = useLine();
  useLayoutEffect(() => lineStore.set(current), [current]);
  const [seen, setSeen] = useState(current);
  if (seen !== current) {
    setSeen(current);
    setReveal(placeOnScreen(place(current)));
  }
  const anchor = useRef<TrackId | null>(null);
  const rest = useRef(0);
  const inSet = new Set(set.map((item) => item.id));

  function selectRange(to: number) {
    const from = Math.max(0, place(anchor.current ?? cursor));
    anchor.current = found[from].id;
    onSelect(found.slice(Math.min(from, to), Math.max(from, to) + 1).map((t) => t.id));
  }

  function step(by: number, range: boolean, repeat: boolean) {
    const at = place(lineStore.get());
    const index = at < 0 ? 0 : Math.max(0, Math.min(found.length - 1, at + by));
    const track = found[index];
    if (range) selectRange(index);
    else anchor.current = track.id;
    lineStore.set(track.id);
    setReveal(placeOnScreen(index));
    clearTimeout(rest.current);
    if (onStep && !repeat) return onStep(track);
    // The deck and the sound follow when the person rests on a track.
    rest.current = window.setTimeout(() => {
      if (onStep) return onStep(track);
      const { playing: sounds, mode } = player.state();
      if (sounds && mode === 'drops') return player.skipTo(track);
      load(track.id);
      if (sounds) player.play(track);
    }, KEY_REST);
  }

  const onKey = (event: KeyboardEvent) => {
    if (isWriting(event.target) || !found.length) return;
    const command = event.metaKey || event.ctrlKey;
    if (event.key === 'ArrowDown') step(1, event.shiftKey, event.repeat);
    else if (event.key === 'ArrowUp') step(-1, event.shiftKey, event.repeat);
    else if (event.key === 'Enter' && cursor && place(cursor) >= 0) {
      if (event.repeat || hasKeyFocus(event.target as Element)) return;
      onAdd(found.filter((t) => (selected.has(cursor) ? selected.has(t.id) : t.id === cursor)));
    } else if (event.key === 'a' && command) onSelect(found.map((t) => t.id));
    else if (event.key === 'Escape' && selected.size) onSelect([]);
    else return;
    event.preventDefault();
  };
  const newestKey = useRef(onKey);
  useEffect(() => void (newestKey.current = onKey));
  useEffect(() => {
    const listen = (event: KeyboardEvent) => newestKey.current(event);
    addEventListener('keydown', listen);
    return () => {
      removeEventListener('keydown', listen);
      clearTimeout(rest.current);
    };
  }, []);

  useEffect(() => void (lastCurrent = current), [current]);

  const list = useRef<HTMLDivElement>(null);
  const choose = useRef(onChoose);
  useEffect(() => void (choose.current = onChoose));
  useEffect(() => {
    const press = watchLongPress(list.current!, (event) => {
      const id = idUnder(event.target);
      if (id) choose.current(id);
    });
    return press.stop;
  }, []);

  const trackOf = (event: MouseEvent) => found.find((t) => t.id === idUnder(event.target));
  const onClick = (event: MouseEvent) => {
    const track = trackOf(event);
    if (!track) return;
    if ((event.target as Element).closest('button')) return inSet.has(track.id) ? act({ type: 'remove', ids: [track.id] }) : act({ type: 'add', ids: [track.id] });
    if (event.shiftKey) return selectRange(place(track.id));
    anchor.current = track.id;
    if (event.metaKey || event.ctrlKey) return onChoose(track.id);
    lineStore.set(track.id);
    // The second click of a double click must not stop the sound.
    if (event.detail < 2) onPress(track);
  };

  return (
    <div
      ref={list}
      className="results"
      role="listbox"
      tabIndex={0}
      aria-label={m.explore_tracks()}
      aria-multiselectable
      aria-activedescendant={cursor ? rowId(cursor) : undefined}
      onClick={onClick}
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      onMouseOver={(event) => onPoint(trackOf(event)?.id ?? null)}
      onMouseLeave={() => onPoint(null)}
    >
      <VirtualList
        items={found}
        rowHeight={height}
        reveal={reveal}
        row={(track, top) => (
          <Row
            key={track.id}
            track={track}
            top={top}
            height={height}
            why={why?.get(track.id)}
            stats={stats ? statsOf(track) : ''}
            active={track.id === cursor}
            selected={selected.has(track.id)}
            inSet={inSet.has(track.id)}
            sounds={playing.playing && playing.id === track.id}
            pad={pad}
            note={track.missing ? m.explore_file_missing() : notesUnplaced && track.x == null ? m.explore_not_on_map() : ''}
          />
        )}
      />
    </div>
  );
}

interface RowProps {
  track: Track;
  top: number;
  height: number;
  why?: Why;
  stats: string;
  active: boolean;
  selected: boolean;
  inSet: boolean;
  sounds: boolean;
  note: string;
  pad: PadRow[];
}

const Row = memo(function Row({ track, top, height, why, stats, active, selected, inSet, sounds, note, pad }: RowProps) {
  const draw = useCallback((canvas: HTMLCanvasElement) => drawStrip(canvas, track), [track]);
  const settled = useSettled();
  return (
    <div
      id={rowId(track.id)}
      className="result"
      role="option"
      aria-selected={selected}
      data-track={track.id}
      data-active={active || undefined}
      data-sounds={sounds || undefined}
      style={{ height, transform: `translateY(${top}px)` }}
    >
      <span className="result-cover">
        {settled ? <Cover id={track.id} size={42} /> : <span className="cover" style={{ width: 42, height: 42 }} />}
        <span className="result-play">{sounds ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}</span>
      </span>
      <span className="result-name">
        <span className="cut" title={track.title}>{track.title}</span>
        <small className="result-sub">
          {stats && <b className="result-stats">{stats}</b>}
          <em className="cut">{note && <>{note} </>}{track.artist || m.artist_unknown()}</em>
          <Chips words={track.tags} pad={pad} />
        </small>
      </span>
      <Canvas className="result-strip" draw={draw} aria-hidden="true" />
      <span className="result-facts">
        <span>{bpmText(track)}</span>
        <small>{track.key ?? m.core_unknown_key()}</small>
      </span>
      <button
        className={inSet ? 'quiet icon is-in-set' : 'quiet icon'}
        tabIndex={-1}
        aria-label={inSet ? m.explore_remove_title({ title: track.title }) : m.explore_add_title({ title: track.title })}
        title={inSet ? m.explore_in_set_remove() : m.explore_add_to_set()}
      >
        {inSet ? <IconCheck size={18} stroke={2.25} /> : <IconPlus size={18} stroke={1.75} />}
      </button>
      {why && <small className={why.good ? 'result-fit good cut' : 'result-fit cut'} title={textOf(why.text)}>{textOf(why.text)}</small>}
    </div>
  );
});

/** Such as "★★★★ 7 plays". */
const statsOf = ({ virtualDj }: Track) => [virtualDj?.stars && '★'.repeat(virtualDj.stars), virtualDj?.plays && m.explore_plays({ count: virtualDj.plays })].filter(Boolean).join(' ');

/** False for the first moment. Rows that only go past in a fast scroll do not ask for a picture. */
function useSettled() {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(true), 80);
    return () => clearTimeout(timer);
  }, []);
  return settled;
}
