import { IconArrowBackUp } from '@tabler/icons-react';
import { useState } from 'react';
import type { Failure } from '../../../core/exportRun';
import { VIRTUALDJ, type ExportRun } from '../../../core/types';
import { Dialog } from '../../Dialog';
import { firstInDialog } from '../../focus';
import { useStore } from '../../store';
import { dateText, m, textOf } from '../../words';
import { undoWrite } from './exporter';

function describeRun({ state, list }: ExportRun): string {
  if (state.is === 'failed') return m.export_run_interrupted({ list });
  const undone = state.is === 'undone';
  if ('written' in state && state.written != null) return (undone ? m.export_run_tracks_undone : m.export_run_tracks)({ count: state.written, list });
  return (undone ? m.export_run_files_undone : m.export_run_files)({ list });
}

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
      <h3 id="history-title">{m.export_history()}</h3>
      <ul>
        {runs.map((run) => (
          <li key={run.id}>
            <span>
              {dateText(new Date(run.at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
              <small className="cut">
                {describeRun(run)}
              </small>
            </span>
            {run.canUndo && (
              <button disabled={disabled} onClick={() => setAsked(run)}>
                <IconArrowBackUp size={18} stroke={1.75} aria-hidden /> {run.state.is === 'undone' ? m.export_undo_rest() : m.export_undo()}
              </button>
            )}
            {'failed' in run.state && run.state.failed.length > 0 && <Failed files={run.state.failed} undone={run.state.is === 'undone'} />}
          </li>
        ))}
      </ul>
      {asked && (
        <Dialog title={m.export_undo_title()} onClose={() => setAsked(null)}>
          <div className="stack">
            <p>{m.export_undo_text({ list: asked.list })}</p>
            <div className="row">
              <button ref={firstInDialog} className="go" disabled={disabled} onClick={undo}>{m.export_undo()}</button>
              <button onClick={() => setAsked(null)}>{m.app_cancel()}</button>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}

/** The files that the write, or its undo, could not change. */
function Failed({ files, undone }: { files: Failure[]; undone: boolean }) {
  const byId = useStore((s) => s.byId);
  const nameOf = (id: string) => (id === VIRTUALDJ ? id : (byId.get(id)?.title ?? m.export_track_gone()));
  return (
    <div className="history-failed">
      <small>{undone ? m.export_not_restored() : m.export_not_changed()}</small>
      <ul>
        {/* One track, and also VirtualDJ, can be there more than one time. */}
        {files.map(({ id, reason }, i) => <li key={i}><strong>{nameOf(id)}</strong>: {textOf(reason)}</li>)}
      </ul>
    </div>
  );
}
