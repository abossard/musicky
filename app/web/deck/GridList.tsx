import { IconArrowLeft, IconCheck, IconChevronRight } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { bpmText } from '../../core/bars';
import { count } from '../../core/session';
import { differenceWords } from '../../core/gridDifference';
import type { Track, TrackId } from '../../core/types';
import { Cover } from '../Cover';
import { registerKeys } from '../Help';
import { notify } from '../notice';
import { player } from '../player';
import { load, sourceOf, useStore } from '../store';
import { decideGrids } from './edit';
import { editing } from './editing';
import './GridList.css';
import { decisionOf, fromVirtualDj, gridQuestions, keepGrid, type GridKind, type GridQuestion } from './grids';

registerKeys('collect', [
  { keys: 'Up, Down', text: 'In the list of beat grids: go to the track before or after' },
  { keys: 'K', text: 'In the list of beat grids: keep the grid of Musicky' },
  { keys: 'V', text: 'In the list of beat grids: take the grid of VirtualDJ' },
]);

const useQuestions = () => {
  const tracks = useStore((s) => s.tracks);
  const edits = useStore((s) => s.person.edits);
  return useMemo(() => gridQuestions(tracks, edits), [tracks, edits]);
};

/** One line in Collect. It opens the list. */
export function GridLine({ onOpen }: { onOpen: () => void }) {
  const { length } = useQuestions();
  if (!length) return null;
  return (
    <button className="grid-line" onClick={onOpen}>
      Beat grids: {count(length, 'track is', 'tracks are')} different in VirtualDJ
      <IconChevronRight size={18} stroke={1.75} />
    </button>
  );
}

const KINDS: { kind: GridKind; name: string }[] = [
  { kind: 'bar 1', name: 'Bar 1 is different' },
  { kind: 'beats', name: 'Beats earlier or later' },
  { kind: 'tempo', name: 'Tempo is different' },
];

/** The cursor rests this long on a track before its sound starts, in milliseconds. */
const REST = 110;

/** All tracks where VirtualDJ has a different beat grid. The deck shows both grids of the track, and the clicks tell which one is correct. */
export function GridList({ onClose }: { onClose: () => void }) {
  const open = useQuestions();
  // The rows stay at their place after a decision, so nothing jumps, and an undo shows at once.
  const [all] = useState(open);
  const [kind, setKind] = useState<GridKind | null>(null);
  const rows = kind ? all.filter((row) => row.kind === kind) : all;
  const current = useStore((s) => s.current);
  const byId = useStore((s) => s.byId);
  const edits = useStore((s) => s.person.edits);
  const decisions = useMemo(() => new Map(all.map(({ track }) => [track.id, decisionOf(sourceOf(track.id) ?? track, edits[track.id])])), [all, edits]);
  const left = [...decisions.values()].filter((decision) => decision === null).length;
  const list = useRef<HTMLOListElement>(null);
  const rest = useRef(0);
  const place = rows.findIndex((row) => row.track.id === current);

  const show = ({ track }: GridQuestion, plays: boolean) => {
    load(track.id);
    editing.open({ is: 'grid', clicks: 'shown' });
    list.current?.querySelector(`[data-id="${track.id}"]`)?.scrollIntoView({ block: 'nearest' });
    // The keys are for the list, not for the button that the person clicked.
    list.current?.focus({ preventScroll: true });
    clearTimeout(rest.current);
    if (plays) rest.current = window.setTimeout(() => player.play(byId.get(track.id) ?? track), REST);
  };
  const go = (row: GridQuestion | undefined) => row && show(row, player.state().playing);
  const openRow = (from: number) => rows.slice(from).find(({ track }) => decisions.get(track.id) === null);

  useEffect(() => {
    const first = openRow(0);
    if (first) show(first, false);
    return () => {
      clearTimeout(rest.current);
      editing.close();
    };
    // Only when the list opens and for a different kind.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // After a decision, also one with a key in the deck, the next track comes. An own change of the grid is not the end of the work on it.
  const decision = current && decisions.get(current);
  const before = useRef({ current, decision });
  useEffect(() => {
    const was = before.current;
    before.current = { current, decision };
    if (was.current === current && was.decision === null && (decision === 'kept' || decision === 'virtualdj')) go(openRow(place + 1) ?? openRow(0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, decision]);

  const keep = (track: Track) => decideGrids([[track.id, keepGrid((sourceOf(track.id) ?? track).grid)]]);
  const take = (track: Track) => track.virtualDjGrid && decideGrids([[track.id, fromVirtualDj(track.virtualDjGrid)]]);

  useEffect(() => {
    const keys: Record<string, () => void> = {
      ArrowUp: () => go(rows[place - 1]),
      ArrowDown: () => go(rows[place + 1]),
      k: () => rows[place] && keep(rows[place].track),
      v: () => rows[place] && take(rows[place].track),
      Escape: onClose,
    };
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
      const action = keys[event.key.length > 1 ? event.key : event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      action();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  });

  const sameBeats = open.filter((question) => question.kind === 'bar 1');
  const takeAll = () => {
    decideGrids(sameBeats.map(({ track }): [TrackId, ReturnType<typeof fromVirtualDj>] => [track.id, fromVirtualDj(track.virtualDjGrid!)]));
    notify(`${count(sameBeats.length, 'track has', 'tracks have')} the beat grid of VirtualDJ now. Undo brings the old ones back.`);
  };
  return (
    <div className="view grids with-deck">
      <div className="row grids-head">
        <button className="quiet icon" aria-label="Back to Collect" title="Back (Escape)" onClick={onClose}>
          <IconArrowLeft size={18} stroke={1.75} />
        </button>
        <h2>Beat grids in VirtualDJ</h2>
        <span className="dim" role="status">{left ? `${left} of ${count(all.length, 'track')} to decide` : 'All decided'}</span>
      </div>
      <p className="dim grids-how">Play a track to hear its clicks, first the ones of Musicky, then the ones of VirtualDJ. Keep the grid that is on the beat. The files do not change.</p>
      <div className="row">
        <div className="segments grids-kinds" role="group" aria-label="Kind of difference">
          <button aria-pressed={!kind} onClick={() => setKind(null)}>All <small>{all.length}</small></button>
          {KINDS.map((k) => (
            <button key={k.kind} aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}>
              {k.name} <small>{all.filter((row) => row.kind === k.kind).length}</small>
            </button>
          ))}
        </div>
        {(!kind || kind === 'bar 1') && sameBeats.length > 1 && (
          <button className="push" title="These tracks have the same tempo and the same beats in both. Only bar 1 is a different beat." onClick={takeAll}>
            Take VirtualDJ for all {sameBeats.length} where bar 1 is different
          </button>
        )}
      </div>
      <ol ref={list} className="grids-rows scroll" tabIndex={-1} aria-label="Tracks with a different beat grid in VirtualDJ">
        {rows.map((row) => (
          <Row key={row.track.id} row={row} decision={decisions.get(row.track.id)!} isCurrent={row.track.id === current} onShow={() => show(row, true)} onKeep={() => keep(row.track)} onTake={() => take(row.track)} />
        ))}
      </ol>
    </div>
  );
}

const DECIDED = { kept: 'Musicky', virtualdj: 'VirtualDJ', person: 'Changed by you' } as const;

interface RowProps {
  row: GridQuestion;
  decision: ReturnType<typeof decisionOf>;
  isCurrent: boolean;
  onShow: () => void;
  onKeep: () => void;
  onTake: () => void;
}

function Row({ row: { track }, decision, isCurrent, onShow, onKeep, onTake }: RowProps) {
  const { grid } = sourceOf(track.id) ?? track;
  return (
    <li data-id={track.id} aria-current={isCurrent || undefined}>
      <button className="grids-track" onClick={onShow} aria-label={`Hear ${track.title}`}>
        <Cover id={track.id} size={40} />
        <span>
          <span className="cut">{track.title}</span>
          <small className="cut">{track.artist || 'Artist unknown'}</small>
        </span>
      </button>
      <span className="grids-words">
        VirtualDJ: {differenceWords(grid, track.virtualDjGrid!, track.duration)}
        <small className="cut">{bpmText({ grid })} BPM</small>
      </span>
      {decision ? (
        <span className="grids-decided"><IconCheck size={18} stroke={1.75} /> {DECIDED[decision]}</span>
      ) : (
        <span className="segments">
          <button onClick={onKeep}>Keep Musicky {isCurrent && <kbd>K</kbd>}</button>
          <button onClick={onTake}>Take VirtualDJ {isCurrent && <kbd>V</kbd>}</button>
        </span>
      )}
    </li>
  );
}
