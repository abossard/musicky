import { IconArrowBackUp } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../../core/session';
import { VIRTUALDJ, type ExportRun } from '../../../core/types';
import { Dialog } from '../../Dialog';
import { firstInDialog } from '../../focus';
import { useStore } from '../../store';
import { undoWrite } from './exporter';

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** All writes, the newest first. */
export function History({ runs, disabled }: { runs: ExportRun[]; disabled: boolean }) {
  const [asked, setAsked] = useState<ExportRun | null>(null);
  if (!runs.length) return null;
  const undo = () => {
    void undoWrite(asked!.id);
    setAsked(null);
  };
  return (
    <section className="history" aria-labelledby="history-title">
      <h3 id="history-title">History</h3>
      <ul>
        {runs.map((run) => (
          <li key={run.id}>
            <span>
              {date.format(new Date(run.at))}
              <small className="cut">
                {run.stopped ? 'Musicky stopped during the write' : `${count(run.written, 'track')} written`} for “{run.list}”{run.undone && ', undone'}
              </small>
            </span>
            {run.canUndo && (
              <button disabled={disabled} onClick={() => setAsked(run)}>
                <IconArrowBackUp size={18} stroke={1.75} aria-hidden /> {run.undone ? 'Undo the rest' : 'Undo this write'}
              </button>
            )}
            {run.failed.length > 0 && <Failed run={run} />}
          </li>
        ))}
      </ul>
      {asked && (
        <Dialog title="Undo this write?" onClose={() => setAsked(null)}>
          <div className="stack">
            <p>Musicky puts the files back as they were before the write for “{asked.list}”. A file that changed after the write stays as it is.</p>
            <div className="row">
              <button ref={firstInDialog} className="go" onClick={undo}>Undo this write</button>
              <button onClick={() => setAsked(null)}>Cancel</button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** The files that the write, or its undo, could not change. */
function Failed({ run }: { run: ExportRun }) {
  const byId = useStore((s) => s.byId);
  const nameOf = (id: string) => (id === VIRTUALDJ ? id : (byId.get(id)?.title ?? 'A track that left the library'));
  return (
    <div className="history-failed">
      <small>{run.undone ? 'These did not go back:' : 'These did not change:'}</small>
      <ul>
        {/* One track, and also VirtualDJ, can be there more than one time. */}
        {run.failed.map(({ id, reason }, i) => <li key={i}><strong>{nameOf(id)}</strong>: {reason}</li>)}
      </ul>
    </div>
  );
}
