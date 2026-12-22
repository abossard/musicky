import { useMemo } from 'react';
import { count } from '../../../core/session';
import { act, useStore } from '../../store';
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
          ? `This session uses ${count(chosen.length, 'folder')} with ${count(used, 'track')}.`
          : 'This session uses all folders. Select folders to use only these.'}
      </p>
      <div className="folders" role="group" aria-label="Folders in this session">
        <button aria-pressed={!scope.length} onClick={() => act({ type: 'scope', folders: [] })}>
          <span className="cut">All folders</span>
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
