import { IconChevronDown, IconCopy, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useState } from 'react';
import { routeOf } from '../../core/session';
import type { SetItem } from '../../core/types';
import { sessions, useStore } from '../store';
import { NameForm } from './NameForm';
import { Popover } from './Popover';
import { when } from './when';
import { listOf, m } from '../words';

const ICON = { size: 18, stroke: 1.75 };

export function SessionMenu() {
  const name = useStore((s) => s.session.name);
  return (
    <Popover
      label={m.app_session()}
      className="session-button"
      aria-label={m.app_session_named({ name })}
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

  if (task === 'rename') return <NameForm label={m.app_rename_label()} start={session.name} save={m.app_rename()} onSave={(name) => run(sessions.rename(name))} />;
  if (task === 'copy') return <NameForm label={m.app_copy_label()} start={m.app_copy_name({ name: session.name })} save={m.app_copy()} onSave={(name) => run(sessions.create(name, session.id))} />;
  if (task === 'new') return <NameForm label={m.app_new_session_label()} start={m.app_session_number({ number: all.length + 1 })} save={m.app_start()} onSave={(name) => run(sessions.create(name))} />;
  if (task === 'delete') {
    return (
      <div className="stack">
        <h3>{m.app_delete_question({ name: session.name })}</h3>
        <p>{lost(session.state.set, session.snapshots.length)} {m.app_delete_forever()}</p>
        <div className="row">
          <button autoFocus onClick={close}>{m.app_cancel()}</button>
          <button className="danger" onClick={() => void run(sessions.delete(session.id))}>{m.app_delete_session()}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <div>
        <h3 className="session-name">{session.name}</h3>
        <small>{m.app_session_summary({ tracks: routeOf(session.state.set).length, snapshots: session.snapshots.length })}</small>
      </div>
      <div className="row">
        <button onClick={() => setTask('rename')}><IconPencil {...ICON} />{m.app_rename()}</button>
        <button onClick={() => setTask('copy')}><IconCopy {...ICON} />{m.app_copy()}</button>
        <button className="push" onClick={() => setTask('delete')}><IconTrash {...ICON} />{m.app_delete()}</button>
      </div>
      <div className="popover-part stack">
        {others.length > 0 && (
          <>
            <small id="other-sessions">{m.app_other_sessions()}</small>
            <ul className="list sessions" aria-labelledby="other-sessions">
              {others.map((s) => (
                <li key={s.id}>
                  <button className="line quiet" onClick={() => void run(sessions.open(s.id))}>
                    <span className="cut">{s.name}</span>
                    <small>{m.app_tracks({ count: s.tracks })}</small>
                    <small>{when(s.updated)}</small>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
        <button className="new-session" onClick={() => setTask('new')}><IconPlus {...ICON} />{m.app_new_session()}</button>
      </div>
    </div>
  );
}

/** What the question to delete a session names. */
export function lost(set: SetItem[], snapshots: number) {
  const tracks = routeOf(set).length;
  const crate = set.length - tracks;
  const parts = [tracks > 0 && m.app_delete_set({ count: tracks }), crate > 0 && m.app_delete_crate({ count: crate }), snapshots > 0 && m.app_delete_snapshots({ count: snapshots })].filter((part) => part !== false);
  return parts.length ? m.app_delete_removes({ list: listOf(parts) }) : '';
}
