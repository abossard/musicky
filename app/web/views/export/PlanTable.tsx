import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { KeyboardEvent } from 'react';
import type { TrackChange, TrackId } from '../../../core/types';
import { playOrStop } from '../../playOrStop';
import { useStore } from '../../store';
import { inReadingOrder } from './changes';

/** All changes that a write makes, one line for each track. A click on a track plays it. */
export function PlanTable({ changes }: { changes: TrackChange[] }) {
  const byId = useStore((s) => s.byId);
  const current = useStore((s) => s.current);
  const rows = inReadingOrder(changes);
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

  return (
    <table className="plan">
      <thead>
        <tr>
          <th scope="col">Track</th>
          <th scope="col">MP3 file</th>
          <th scope="col">VirtualDJ</th>
        </tr>
      </thead>
      <tbody onKeyDown={onKeyDown}>
        {rows.map(({ change, state, place }) => {
          const track = byId.get(change.id);
          return (
            <tr key={change.id} data-state={state}>
              <td>
                <button className="quiet plan-track" aria-pressed={current === change.id} tabIndex={change.id === active.change.id ? 0 : -1} onClick={() => play(change.id)} title={change.file}>
                  <span className="plan-place">{place}</span>
                  <span className="cut">
                    <strong>{track?.title ?? change.file}</strong> <small>{track?.artist}</small>
                  </span>
                </button>
              </td>
              {state === 'ready' ? (
                <>
                  <td>{change.mp3.join(', ')}</td>
                  <td>{change.virtualDj.join(', ')}</td>
                </>
              ) : (
                <td colSpan={2}>
                  {state === 'blocked' ? <IconAlertTriangle size={16} stroke={2} aria-hidden /> : <IconCheck size={16} stroke={2} aria-hidden />} {change.blocked ?? 'Up to date'}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
