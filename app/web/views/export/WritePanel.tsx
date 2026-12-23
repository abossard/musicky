import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../../core/session';
import { VIRTUALDJ, type ExportRun } from '../../../core/types';
import { Dialog } from '../../Dialog';
import { firstInDialog } from '../../focus';
import { useStore } from '../../store';
import { describeWrite, type Summary } from './changes';
import { check, write } from './exporter';
import type { Export } from './machine';

interface WritePanelProps {
  summary: Summary;
  state: Export;
}

/** The one button that writes, with everything that the person must know before and after. */
export function WritePanel({ summary, state }: WritePanelProps) {
  const [asking, setAsking] = useState(false);
  const { ready, blocked, waitsForVirtualDj } = summary;
  const label = ready ? `Write ${count(ready, 'track')}` : 'Nothing to write';
  const start = () => {
    setAsking(false);
    void write();
  };
  return (
    <div className="write">
      {waitsForVirtualDj && (
        <div className="virtualdj-open" role="alert">
          <IconAlertTriangle size={18} stroke={1.75} aria-hidden />
          <p>
            <strong>VirtualDJ is open.</strong> Close it first. If not, it removes the changes when it closes. You can also clear the VirtualDJ boxes.
          </p>
          <button onClick={() => void check()}>Check again</button>
        </div>
      )}
      {state.is === 'writing' || state.is === 'undoing' ? (
        <div className="write-busy" role="status">
          <span>{state.is === 'writing' ? `Musicky writes ${count(ready, 'track')}. Do not close it now.` : 'Musicky puts the old files back.'}</span>
          <progress />
        </div>
      ) : (
        <button className="go" disabled={!ready || waitsForVirtualDj} onClick={() => setAsking(true)}>{label}</button>
      )}
      {'last' in state && state.last?.state.is === 'done' ? (
        <Result run={state.last} hasVirtualDj={summary.hasVirtualDj} />
      ) : (
        <small>{ready ? 'Musicky makes a backup before each write.' : blocked ? 'Musicky cannot write the blocked tracks. The table shows why.' : 'Your files already have all changes.'}</small>
      )}
      {asking && (
        <Dialog title={`${label}?`} onClose={() => setAsking(false)}>
          <div className="stack">
            <p>{describeWrite(summary)}</p>
            {blocked > 0 && <p className="dim">{blocked === 1 ? '1 blocked track stays as it is.' : `${blocked} blocked tracks stay as they are.`}</p>}
            <div className="row">
              <button ref={firstInDialog} className="go" disabled={state.is !== 'planned' || !ready} onClick={start}>{label}</button>
              <button onClick={() => setAsking(false)}>Cancel</button>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}

/** How the last write ended, and what to do now. */
function Result({ run: { state, list, more }, hasVirtualDj }: { run: ExportRun; hasVirtualDj: boolean }) {
  const writesList = useStore((s) => s.session.state.targets.list && s.session.state.set.length > 0);
  if (state.is !== 'done') return null;
  const { written, failed } = state;
  const isListed = hasVirtualDj && writesList && !failed.some(({ id }) => id === VIRTUALDJ);
  return (
    <p className="write-result" role="status">
      {failed.length ? <IconAlertTriangle size={18} stroke={1.75} aria-hidden /> : <IconCheck size={18} stroke={2} aria-hidden />}
      <span>
        {count(written, 'track')} written{failed.length > 0 && `, ${failed.length} failed. The history shows why`}.
        {isListed && ` Now open VirtualDJ. Your set is in the list “${list}”${more ? `, and the songs that are aside are in “${more}”` : ''}.`}
      </span>
    </p>
  );
}
