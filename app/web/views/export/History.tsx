import { IconArrowBackUp } from '@tabler/icons-react';
import { count } from '../../../core/session';
import type { ExportRun } from '../../../core/types';
import { useStore } from '../../store';
import { undoWrite } from './exporter';

/** The server uses this name in place of a track when it could not write the files of VirtualDJ. */
const VIRTUALDJ = 'VirtualDJ';

const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** The writes of all sessions, the newest first. Only the last write can go back, then the one before. */
export function History({ runs, disabled }: { runs: ExportRun[]; disabled: boolean }) {
  const byId = useStore((s) => s.byId);
  if (!runs.length) return null;
  return (
    <section className="history" aria-labelledby="history-title">
      <h3 id="history-title">History</h3>
      <ul>
        {runs.map((run) => (
          <li key={run.id}>
            <span>
              {date.format(new Date(run.at))}
              <small className="cut">
                {run.stopped ? 'The write stopped before its end' : `${count(run.written, 'track')} written`} for “{run.list}”
              </small>
            </span>
            {run.canUndo ? (
              <button disabled={disabled} onClick={() => void undoWrite(run.id)}>
                <IconArrowBackUp size={18} stroke={1.75} aria-hidden /> {run.undone ? 'Try the rest again' : 'Undo this write'}
              </button>
            ) : (
              run.undone && <span className="dim">Undone</span>
            )}
            {run.failed.length > 0 && (
              <ul className="history-failed" aria-label="Not written">
                {run.failed.map(({ id, reason }) => (
                  <li key={`${id} ${reason}`}>
                    <strong>{id === VIRTUALDJ ? id : (byId.get(id)?.title ?? 'A track that left the library')}</strong>: {reason}
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
