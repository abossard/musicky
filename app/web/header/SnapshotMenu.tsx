import { IconCamera, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../core/session';
import type { Snapshot } from '../../core/types';
import { deleteSnapshot, saveSnapshot, useStore } from '../store';
import { CompareDialog } from './CompareDialog';
import { NameForm } from './NameForm';
import { Popover } from './Popover';
import { when } from './when';

const ICON = { size: 18, stroke: 1.75 };

export function SnapshotMenu() {
  const snapshots = useStore((s) => s.session.snapshots);
  const [compared, setCompared] = useState<Snapshot | null>(null);
  return (
    <>
      <Popover
        label="Snapshots"
        aria-label={`Snapshots, ${snapshots.length}`}
        trigger={
          <>
            <IconCamera {...ICON} />
            <span className="wide-only">Snapshots</span>
            {snapshots.length > 0 && <span className="dim wide-only">{snapshots.length}</span>}
          </>
        }
      >
        {(close) => (
          <div className="stack">
            <NameForm key={snapshots.length} label="Save the present state as a snapshot" start={nextName(snapshots)} save="Save" onSave={saveSnapshot} />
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
              <p className="dim">You have no snapshots yet. Save one before you try a different idea. You can compare it and return to it.</p>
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
        <span className="cut">Delete “{snapshot.name}”?</span>
        <button autoFocus onClick={() => setAsks(false)}>Keep</button>
        <button className="danger" onClick={() => void deleteSnapshot(snapshot.id)}>Delete</button>
      </li>
    );
  }
  return (
    <li className="snapshot">
      <span>
        <span className="cut">{snapshot.name}</span>
        <small className="cut">{count(snapshot.state.set.length, 'track')} · {when(snapshot.created)}</small>
      </span>
      <button aria-label={`Compare ${snapshot.name} with now`} onClick={onCompare}>Compare</button>
      <button className="quiet icon" aria-label={`Delete snapshot ${snapshot.name}`} title="Delete" onClick={() => setAsks(true)}>
        <IconTrash {...ICON} />
      </button>
    </li>
  );
}

function nextName(snapshots: Snapshot[]) {
  const numbers = snapshots.map((s) => Number(/^Snapshot (\d+)$/.exec(s.name)?.[1] ?? 0));
  return `Snapshot ${Math.max(0, ...numbers) + 1}`;
}
