import { IconCamera, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { routeOf } from '../../core/session';
import type { Snapshot } from '../../core/types';
import { sessions, useStore } from '../store';
import { CompareDialog } from './CompareDialog';
import { NameForm } from './NameForm';
import { Popover } from './Popover';
import { when } from './when';
import { m } from '../words';

const ICON = { size: 18, stroke: 1.75 };

export function SnapshotMenu() {
  const snapshots = useStore((s) => s.session.snapshots);
  const [compared, setCompared] = useState<Snapshot | null>(null);
  return (
    <>
      <Popover
        label={m.app_snapshots()}
        aria-label={m.app_snapshots_count({ count: snapshots.length })}
        trigger={
          <>
            <IconCamera {...ICON} />
            {snapshots.length > 0 && <span className="dim wide-only">{snapshots.length}</span>}
          </>
        }
      >
        {(close) => (
          <div className="stack">
            <NameForm key={snapshots.length} label={m.app_snapshot_new()} start={nextName(snapshots)} save={m.app_save()} onSave={sessions.saveSnapshot} />
            {snapshots.length ? (
              <ul className="list popover-part">
                {snapshots.toReversed().map((snapshot) => (
                  <SnapshotLine
                    key={snapshot.id}
                    snapshot={snapshot}
                    onCompare={() => {
                      close();
                      setCompared(snapshot);
                    }}
                  />
                ))}
              </ul>
            ) : (
              <p className="dim">{m.app_no_snapshots()}</p>
            )}
          </div>
        )}
      </Popover>
      {compared && <CompareDialog snapshot={compared} onClose={() => setCompared(null)} />}
    </>
  );
}

function SnapshotLine({ snapshot, onCompare }: { snapshot: Snapshot; onCompare: () => void }) {
  const [asks, setAsks] = useState(false);
  if (asks) {
    return (
      <li className="snapshot">
        <span className="cut">{m.app_delete_question({ name: snapshot.name })}</span>
        <button autoFocus onClick={() => setAsks(false)}>{m.app_cancel()}</button>
        <button className="danger" onClick={() => void sessions.deleteSnapshot(snapshot.id)}>{m.app_delete()}</button>
      </li>
    );
  }
  return (
    <li className="snapshot">
      <span>
        <span className="cut">{snapshot.name}</span>
        <small className="cut">{m.app_tracks({ count: routeOf(snapshot.state.set).length })} · {when(snapshot.created)}</small>
      </span>
      <button aria-label={m.app_compare_label({ name: snapshot.name })} onClick={onCompare}>{m.app_compare()}</button>
      <button className="quiet icon" aria-label={m.app_snapshot_delete({ name: snapshot.name })} title={m.app_delete()} onClick={() => setAsks(true)}>
        <IconTrash {...ICON} />
      </button>
    </li>
  );
}

function nextName(snapshots: Snapshot[]) {
  const numbers = snapshots.map(({ name }) => {
    const number = Number(/\d+$/.exec(name)?.[0] ?? 0);
    return name === m.app_snapshot_number({ number }) ? number : 0;
  });
  return m.app_snapshot_number({ number: Math.max(0, ...numbers) + 1 });
}
