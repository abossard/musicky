import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import type { TrackChange } from '../../../core/types';
import { load, useStore } from '../../store';
import { inReadingOrder, type ChangeState } from './changes';

/** All changes that a write makes, one row for each track. A click on a track loads it into the deck. */
export function PlanTable({ changes }: { changes: TrackChange[] }) {
  const byId = useStore((s) => s.byId);
  const current = useStore((s) => s.current);
  return (
    <table className="plan">
      <thead>
        <tr>
          <th scope="col">Track</th>
          <th scope="col">MP3 file</th>
          <th scope="col">VirtualDJ</th>
          <th scope="col">State</th>
        </tr>
      </thead>
      <tbody>
        {inReadingOrder(changes).map(({ change, state, place }) => {
          const track = byId.get(change.id);
          return (
            <tr key={change.id} data-state={state}>
              <td>
                <button className="quiet plan-track" aria-pressed={current === change.id} onClick={() => load(change.id)} title={change.file}>
                  <span className="plan-place">{place}</span>
                  <span>
                    <strong className="cut">{track?.title ?? change.file}</strong>
                    <small className="cut">{track?.artist}</small>
                  </span>
                </button>
              </td>
              <td data-label="MP3 file"><Words words={change.mp3} /></td>
              <td data-label="VirtualDJ"><Words words={change.virtualDj} /></td>
              <td data-label="State"><State state={state} reason={change.blocked} /></td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

const Words = ({ words }: { words: string[] }) =>
  words.length ? <ul>{words.map((word) => <li key={word}>{word}</li>)}</ul> : <span className="dim">No change</span>;

const STATES: Record<ChangeState, ReactNode> = {
  ready: 'Ready',
  current: <span className="dim"><IconCheck size={16} stroke={2} aria-hidden /> Up to date</span>,
  blocked: <strong><IconAlertTriangle size={16} stroke={2} aria-hidden /> Blocked</strong>,
};

const State = ({ state, reason }: { state: ChangeState; reason: string | null }) => (
  <>
    {STATES[state]}
    {reason && <small className="plan-reason">{reason}</small>}
  </>
);
