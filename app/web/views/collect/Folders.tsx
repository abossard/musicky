import { useMemo } from 'react';
import { act, useStore } from '../../store';
import { m } from '../../words';
import { foldersOf, toggle } from './summary';

/** The folders of the library. The person chooses which of them the session uses. */
export function Folders() {
  const tracks = useStore((s) => s.library.tracks);
  const scope = useStore((s) => s.session.state.scope);
  const folders = useMemo(() => foldersOf(tracks), [tracks]);
  const chosen = folders.filter(({ name }) => scope.includes(name));
  const used = chosen.reduce((sum, folder) => sum + folder.tracks, 0);
  return (
    <>
      <p className="dim" role="status">
        {scope.length
          ? m.collect_session_folders({ folders: chosen.length, tracks: used })
          : m.collect_session_all()}
      </p>
      <div className="folders" role="group" aria-label={m.collect_session_group()}>
        <button aria-pressed={!scope.length} onClick={() => act({ type: 'scope', folders: [] })}>
          <span className="cut">{m.collect_all_folders()}</span>
          <span>{tracks.length}</span>
        </button>
        {folders.map(({ name, tracks: n }) => (
          <button key={name} title={name} aria-pressed={scope.includes(name)} onClick={() => act({ type: 'scope', folders: toggle(scope, name) })}>
            <span className="cut">{name}</span>
            <span>{n}</span>
          </button>
        ))}
      </div>
    </>
  );
}
