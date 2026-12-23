import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { KeyboardEvent } from 'react';
import type { ExportPlan, TrackChange, TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { playOrStop } from '../../playOrStop';
import { useStore } from '../../store';
import { inReadingOrder } from './changes';

/** All changes that a write makes, one line for each track. A click on a track plays it. */
export function PlanTable({ plan: { changes, outside, more, virtualDj } }: { plan: ExportPlan }) {
  const byId = useStore((s) => s.byId);
  const current = useStore((s) => s.current);
  const hasVirtualDj = virtualDj !== 'absent';
  const route = inReadingOrder(changes.filter((c) => !c.aside));
  const aside = inReadingOrder(changes.filter((c) => c.aside));
  const parts = [
    { name: 'Aside', note: more && `second list, “${more}”`, rows: aside },
    { name: 'Not in the set', note: null, rows: inReadingOrder(outside) },
  ].filter((part) => part.rows.length);
  const rows = [...route, ...parts.flatMap((part) => part.rows)];
  const active = rows.find((row) => row.change.id === current) ?? rows[0];

  const play = (id: TrackId) => {
    const track = byId.get(id);
    if (track) playOrStop(track);
  };
  /** The table is one stop for the Tab key. */
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    buttons[buttons.indexOf(event.target as HTMLButtonElement) + step]?.focus();
  };

  const line = ({ change, state, place }: (typeof rows)[number]) => {
    const track = byId.get(change.id);
    return (
      <tr key={change.id} data-state={state}>
        <td>
          <button className="quiet plan-track" aria-pressed={current === change.id} tabIndex={change.id === active.change.id ? 0 : -1} onClick={() => play(change.id)} title={change.file}>
            <span className="plan-place">{place}</span>
            <Cover id={change.id} size={32} />
            <span className="cut">
              <strong>{track?.title ?? change.file}</strong> <small>{track?.artist}</small>
            </span>
          </button>
        </td>
        {state === 'ready' ? (
          <>
            <Words words={change.mp3} />
            {hasVirtualDj && <Words words={change.virtualDj} stays={change.gridStays} />}
          </>
        ) : (
          <td colSpan={hasVirtualDj ? 2 : 1}>
            {state === 'blocked' ? <IconAlertTriangle size={16} stroke={2} aria-hidden /> : <IconCheck size={16} stroke={2} aria-hidden />} {change.blocked ?? 'Up to date'}
          </td>
        )}
      </tr>
    );
  };

  return (
    <table className="plan" onKeyDown={onKeyDown}>
      <thead>
        <tr>
          <th scope="col">Track</th>
          <th scope="col">MP3 file</th>
          {hasVirtualDj && <th scope="col">VirtualDJ</th>}
        </tr>
      </thead>
      <tbody>{route.map(line)}</tbody>
      {parts.map((part) => (
        <tbody key={part.name}>
          <tr className="plan-part">
            <th scope="rowgroup" colSpan={hasVirtualDj ? 3 : 2}>{part.name}{part.note && <small>{part.note}</small>}</th>
          </tr>
          {part.rows.map(line)}
        </tbody>
      ))}
    </table>
  );
}

/** One line. The full text is in the tip when the line is too short for it. */
function Words({ words, stays }: { words: TrackChange['mp3']; stays?: string }) {
  const text = words.join(', ');
  return (
    <td>
      <span className="plan-words" title={[text, stays].filter(Boolean).join('. ')}>
        {text}
        {stays && <small>{text && '. '}Your beat grid stays in Musicky.</small>}
      </span>
    </td>
  );
}
