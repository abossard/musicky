import { IconArrowUp, IconFolder } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import { count } from '../../../core/session';
import type { FolderListing } from '../../../core/types';
import { api } from '../../api';
import { Dialog } from '../../Dialog';
import { attempt } from '../../notice';

const LAST = 'musicky.collect.folder';

/** Find a folder on the disk and start its analysis. It opens where the person was the last time. */
export function FolderBrowser({ onClose }: { onClose: () => void }) {
  const [here, setHere] = useState<FolderListing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const open = useCallback(async (path?: string) => {
    try {
      setHere(await api.folders(path));
      setError(null);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, []);

  useEffect(() => {
    const last = localStorage.getItem(LAST) ?? undefined;
    void api.folders(last).then(setHere, () => open());
  }, [open]);

  const analyze = async (folder: FolderListing) => {
    setStarting(true);
    const job = await attempt(() => api.startJob('analyze', [folder.path]));
    setStarting(false);
    if (!job) return;
    localStorage.setItem(LAST, folder.parent ?? folder.path);
    onClose();
  };

  return (
    <Dialog title="Add music" onClose={onClose}>
      <div className="browse">
        <div className="browse-place">
          <button className="icon" aria-label="Go to the folder above" title="Go to the folder above" disabled={!here?.parent} onClick={() => void open(here!.parent!)}>
            <IconArrowUp size={18} stroke={1.75} />
          </button>
          <strong className="browse-path" title={here?.path}><bdi>{here?.path}</bdi></strong>
        </div>
        <ul className="list browse-list scroll well" aria-label="Folders">
          {here?.folders.map((folder) => (
            <li key={folder.path}>
              <button className="line" onClick={() => void open(folder.path)}>
                <span className="browse-name">
                  <IconFolder size={18} stroke={1.75} />
                  <span className="cut">{folder.name}</span>
                </span>
                <small>{folder.mp3s > 0 && count(folder.mp3s, 'MP3 file')}</small>
              </button>
            </li>
          ))}
          {here && !here.folders.length && <li className="browse-empty dim">There are no folders in this folder.</li>}
          {!here && <li className="browse-empty dim">{error ? '' : 'Musicky reads the folder.'}</li>}
        </ul>
        {error && <p className="browse-error" role="alert">{error}</p>}
        <p className="dim">Musicky finds the beats and the sections of each MP3 file in this folder, and in the folders inside it. It does not change the files. A long list can take hours. You can stop it.</p>
        <div className="row">
          <button className="go" disabled={!here || starting || (!here.mp3s && !here.folders.length)} onClick={() => void analyze(here!)}>
            {here?.mp3s ? `Analyze this folder (${count(here.mp3s, 'MP3 file')})` : 'Analyze this folder'}
          </button>
          <button onClick={onClose}>Cancel</button>
        </div>
      </div>
    </Dialog>
  );
}
