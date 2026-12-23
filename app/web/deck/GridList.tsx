import { IconArrowLeft, IconCheck, IconChevronRight } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { differenceWords } from '../../core/gridDifference';
import { Cover } from '../Cover';
import { isForView } from '../focus';
import { registerKeys } from '../Help';
import { notify } from '../notice';
import { player } from '../player';
import { load, sourceOf, useStore } from '../store';
import { decideGrids } from './edit';
import { editing } from './editing';
import './GridList.css';
import { decisionOf, fromVirtualDj, gridQuestions, keepGrid, type GridKind, type GridQuestion } from './grids';
import { bpmText, m, textOf } from '../words';

registerKeys('collect', [
  { keys: 'Up, Down', text: m.deck_key_list_move },
  { keys: 'K', text: m.deck_key_list_keep },
  { keys: 'V', text: m.deck_key_list_take },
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
      {m.deck_grid_line({ count: length })}
      <IconChevronRight size={18} stroke={1.75} />
    </button>
  );
}

const KINDS: { kind: GridKind; name: () => string }[] = [
  { kind: 'bar 1', name: m.deck_kind_bar_one },
  { kind: 'beats', name: m.deck_kind_beats },
  { kind: 'tempo', name: m.deck_kind_tempo },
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

  const keep = ({ track, copies }: GridQuestion) => decideGrids([track, ...copies].map((t) => [t.id, keepGrid((sourceOf(t.id) ?? t).grid)]));
  const takeGrids = (questions: GridQuestion[]) => decideGrids(questions.flatMap(({ track, copies }) => [track, ...copies]).map((t) => [t.id, fromVirtualDj(t.virtualDjGrid!)]));

  useEffect(() => {
    const keys: Record<string, () => void> = {
      ArrowUp: () => go(rows[place - 1]),
      ArrowDown: () => go(rows[place + 1]),
      k: () => rows[place] && keep(rows[place]),
      v: () => rows[place] && takeGrids([rows[place]]),
      Escape: onClose,
    };
    const press = (event: KeyboardEvent) => {
      if (!isForView(event)) return;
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
    takeGrids(sameBeats);
    notify(m.deck_grids_taken({ count: sameBeats.length }));
  };
  return (
    <div className="view grids with-deck">
      <div className="row grids-head">
        <button className="quiet icon" aria-label={m.deck_back_to_collect()} title={m.deck_back_key()} onClick={onClose}>
          <IconArrowLeft size={18} stroke={1.75} />
        </button>
        <h2>{m.deck_grids_title()}</h2>
        <span className="dim" role="status">{left ? m.deck_grids_left({ left, count: all.length }) : m.deck_grids_done()}</span>
      </div>
      <p className="dim grids-how">{m.deck_grids_how()}</p>
      <div className="row">
        <div className="segments grids-kinds" role="group" aria-label={m.deck_grids_kinds()}>
          <button aria-pressed={!kind} onClick={() => setKind(null)}>{m.deck_all()} <small>{all.length}</small></button>
          {KINDS.map((k) => (
            <button key={k.kind} aria-pressed={kind === k.kind} onClick={() => setKind(k.kind)}>
              {k.name()} <small>{all.filter((row) => row.kind === k.kind).length}</small>
            </button>
          ))}
        </div>
        {(!kind || kind === 'bar 1') && sameBeats.length > 1 && (
          <button className="push" title={m.deck_grids_take_title()} onClick={takeAll}>
            {m.deck_grids_take_all({ count: sameBeats.length })}
          </button>
        )}
      </div>
      <ol ref={list} className="grids-rows scroll" tabIndex={-1} aria-label={m.deck_grids_list()}>
        {rows.map((row) => (
          <Row key={row.track.id} row={row} decision={decisions.get(row.track.id)!} isCurrent={row.track.id === current} onShow={() => show(row, true)} onKeep={() => keep(row)} onTake={() => takeGrids([row])} />
        ))}
      </ol>
    </div>
  );
}

const DECIDED = { kept: () => 'Musicky', virtualdj: () => 'VirtualDJ', person: m.deck_edited_by_you };

interface RowProps {
  row: GridQuestion;
  decision: ReturnType<typeof decisionOf>;
  isCurrent: boolean;
  onShow: () => void;
  onKeep: () => void;
  onTake: () => void;
}

function Row({ row: { track, copies }, decision, isCurrent, onShow, onKeep, onTake }: RowProps) {
  const { grid } = sourceOf(track.id) ?? track;
  const artist = track.artist || m.artist_unknown();
  return (
    <li data-id={track.id} aria-current={isCurrent || undefined}>
      <button className="grids-track" onClick={onShow} aria-label={m.deck_preview({ title: track.title })}>
        <Cover id={track.id} size={40} />
        <span>
          <span className="cut">{track.title}</span>
          <small className="cut">{copies.length ? m.deck_artist_copies({ artist, count: copies.length + 1 }) : artist}</small>
        </span>
      </button>
      <span className="grids-words">
        {m.deck_virtualdj_difference({ difference: textOf(differenceWords(grid, track.virtualDjGrid!, track.duration)) })}
        <small className="cut">{m.deck_bpm({ bpm: bpmText({ grid }) })}</small>
      </span>
      {decision ? (
        <span className="grids-decided"><IconCheck size={18} stroke={1.75} /> {DECIDED[decision]()}</span>
      ) : (
        <span className="segments">
          <button onClick={onKeep}>{m.deck_keep_musicky()} {isCurrent && <kbd>K</kbd>}</button>
          <button onClick={onTake}>{m.deck_use_virtualdj()} {isCurrent && <kbd>V</kbd>}</button>
        </span>
      )}
    </li>
  );
}
