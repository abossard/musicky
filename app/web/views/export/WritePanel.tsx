import { IconAlertTriangle, IconCheck } from '@tabler/icons-react';
import { useState } from 'react';
import { VIRTUALDJ, type ExportRun } from '../../../core/types';
import { Dialog } from '../../Dialog';
import { firstInDialog } from '../../focus';
import { useStore } from '../../store';
import { m } from '../../words';
import { Rich } from '../../Rich';
import { describeWrite, type Summary } from './changes';
import { check, write } from './exporter';
import type { Export } from './machine';

interface WritePanelProps {
  summary: Summary;
  state: Export;
}

/** The one button that exports, with everything that the person must know before and after. */
export function WritePanel({ summary, state }: WritePanelProps) {
  const [asking, setAsking] = useState(false);
  const { ready, blocked, waitsForVirtualDj } = summary;
  const label = ready ? m.export_tracks({ count: ready }) : m.export_nothing();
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
            <Rich text={m.export_virtualdj_open()} parts={{ b: (inside) => <strong>{inside}</strong> }} />
          </p>
          <button onClick={() => void check()}>{m.export_check_again()}</button>
        </div>
      )}
      {state.is === 'writing' || state.is === 'undoing' ? (
        <div className="write-busy" role="status">
          <span>{state.is === 'writing' ? m.export_busy({ count: ready }) : m.export_restoring()}</span>
          <progress />
        </div>
      ) : (
        <button className="go" disabled={!ready || waitsForVirtualDj} onClick={() => setAsking(true)}>{label}</button>
      )}
      {'last' in state && state.last?.state.is === 'done' ? (
        <Result run={state.last} hasVirtualDj={summary.hasVirtualDj} />
      ) : (
        <small>{ready ? m.export_backup() : blocked ? m.export_blocked_why() : m.server_up_to_date()}</small>
      )}
      {asking && (
        <Dialog title={m.export_confirm_title({ count: ready })} onClose={() => setAsking(false)}>
          <div className="stack">
            <p>{describeWrite(summary)}</p>
            {blocked > 0 && <p className="dim">{m.export_blocked_stay({ count: blocked })}</p>}
            {state.is === 'checking' && <p className="dim" role="status">{m.export_checking()}</p>}
            <div className="row">
              <button ref={firstInDialog} className="go" disabled={state.is !== 'planned' || !ready} onClick={start}>{label}</button>
              <button onClick={() => setAsking(false)}>{m.app_cancel()}</button>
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
        {m.export_result({ count: written })}
        {failed.length > 0 && <> {m.export_result_failed({ count: failed.length })}</>}
        {isListed && <> {more ? m.export_listed_crate({ list, crate: more }) : m.export_listed({ list })}</>}
      </span>
    </p>
  );
}
