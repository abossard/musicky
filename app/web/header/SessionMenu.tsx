import { IconChevronDown, IconCopy, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../core/session';
import { sessions, useStore } from '../store';
import { NameForm } from './NameForm';
import { Popover } from './Popover';
import { when } from './when';

const ICON = { size: 18, stroke: 1.75 };

export function SessionMenu() {
  const name = useStore((s) => s.session.name);
  return (
    <Popover
      label="Session"
      className="session-button"
      aria-label={`Session ${name}`}
      trigger={
        <>
          <strong className="cut">{name}</strong>
          <IconChevronDown {...ICON} />
        </>
      }
    >
      {(close) => <SessionPanel close={close} />}
    </Popover>
  );
}

function SessionPanel({ close }: { close: () => void }) {
  const session = useStore((s) => s.session);
  const all = useStore((s) => s.sessions);
  const [task, setTask] = useState<'choose' | 'rename' | 'copy' | 'new' | 'delete'>('choose');
  const others = all.filter((s) => s.id !== session.id);
  const run = (work: Promise<unknown>) => {
    close();
    return work;
  };

  if (task === 'rename') return <NameForm label="New name for this session" start={session.name} save="Rename" onSave={(name) => run(sessions.rename(name))} />;
  if (task === 'copy') return <NameForm label="Name of the copy" start={`${session.name}, copy`} save="Copy" onSave={(name) => run(sessions.create(name, session.id))} />;
  if (task === 'new') return <NameForm label="Name of the new session" start={`Session ${all.length + 1}`} save="Start" onSave={(name) => run(sessions.create(name))} />;
  if (task === 'delete') {
    return (
      <div className="stack">
        <h3>Delete “{session.name}”?</h3>
        <p>{lost(session.state.set.length, session.snapshots.length)} You cannot undo this. Your music files stay.</p>
        <div className="row">
          <button autoFocus onClick={close}>Keep it</button>
          <button className="danger" onClick={() => void run(sessions.delete(session.id))}>Delete session</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <div>
        <h3 className="session-name">{session.name}</h3>
        <small>{count(session.state.set.length, 'track')} in the set, {session.snapshots.length ? count(session.snapshots.length, 'snapshot') : 'no snapshots'}</small>
      </div>
      <div className="row">
        <button onClick={() => setTask('rename')}><IconPencil {...ICON} />Rename</button>
        <button onClick={() => setTask('copy')}><IconCopy {...ICON} />Copy</button>
        <button className="push" onClick={() => setTask('delete')}><IconTrash {...ICON} />Delete</button>
      </div>
      <div className="popover-part stack">
        {others.length > 0 && (
          <>
            <small id="other-sessions">Open a different session</small>
            <ul className="list sessions" aria-labelledby="other-sessions">
              {others.map((s) => (
                <li key={s.id}>
                  <button className="line quiet" onClick={() => void run(sessions.open(s.id))}>
                    <span className="cut">{s.name}</span>
                    <small>{count(s.tracks, 'track')}</small>
                    <small>{when(s.updated)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <button className="new-session" onClick={() => setTask('new')}><IconPlus {...ICON} />New session</button>
      </div>
    </div>
  );
}

function lost(tracks: number, snapshots: number) {
  const parts = [tracks > 0 && `its set of ${count(tracks, 'track')}`, 'its tags and groups', snapshots > 0 && `its ${count(snapshots, 'snapshot')}`].filter((part) => part !== false);
  const text = new Intl.ListFormat('en').format(parts);
  return `This removes ${text}.`;
}
