import { IconFolderPlus, IconX } from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { choose, NO_FOLDERS } from '../../core/folderChoice';
import type { FolderChoice, JobStatus, NewFiles } from '../../core/types';
import { api } from '../api';
import { Online } from '../artist';
import { GridLine, GridList } from '../deck/GridList';
import { useStore } from '../store';
import { listOf, m } from '../words';
import './Collect.css';
import { AddMusic } from './collect/AddMusic';
import { OfferLine } from './explore/Offers';
import { showUntagged } from './explore/useSearch';
import { Coverage } from './collect/Coverage';
import { Folders } from './collect/Folders';
import { JobProgress } from './collect/JobProgress';
import { JOB_TITLES } from './collect/jobs';
import { OldAnalyses } from './collect/OldAnalyses';
import { Problems } from './collect/Problems';

/** The music of the person: which folders the session uses, what Musicky knows, and what to put in order. */
export function Collect() {
  const total = useStore((s) => s.library.tracks.length);
  const busy = useStore((s) => s.job?.running ?? false);
  const asks = useStore((s) => s.online.allowed === null);
  /** The folders that are chosen already when the dialog opens. Null while there is no dialog. */
  const [adding, setAdding] = useState<FolderChoice | null>(null);
  const [grids, setGrids] = useState(false);
  const fresh = useNewFiles();
  const dialog = adding && <AddMusic start={adding} onClose={() => setAdding(null)} />;
  const add = (text: string, isMain: boolean) => (
    <button className={isMain ? 'go' : undefined} disabled={busy} onClick={() => setAdding(NO_FOLDERS)}>
      <IconFolderPlus size={18} stroke={1.75} />
      {text}
    </button>
  );

  /** Until the person answers the question, it stands first: a part of the songs has only the logo of a shop as a picture. */
  const internet = (
    <div className="stack">
      <h3>{m.collect_from_internet()}</h3>
      <Online />
    </div>
  );

  if (grids) return <GridList onClose={() => setGrids(false)} />;
  if (!total) {
    return (
      <>
        <div className="view collect-first">
          {busy ? (
            <>
              <h2>{m.app_no_music_analyzing()}</h2>
              <p>{m.collect_first_wait()}</p>
            </>
          ) : (
            <>
              <h2>{m.collect_first_title()}</h2>
              <p>{m.collect_first_text()}</p>
              {add(m.collect_select_folders(), true)}
            </>
          )}
          <LastJob />
        </div>
        {dialog}
      </>
    );
  }
  return (
    <div className="view collect">
      <LastJob />
      <section className="stack" aria-labelledby="folders-title">
        <div className="row collect-head">
          <h2 id="folders-title">{m.collect_library()}</h2>
          <span className="push" />
          {add(m.collect_add_music(), false)}
          {fresh && fresh.files > 0 && (
            <button className="go" disabled={busy} title={fresh.folders.map((folder) => `${folder.name}: ${folder.files}`).join('\n')} onClick={() => setAdding(chooseAll(fresh))}>
              {m.collect_add_new_files({ count: fresh.files })}
            </button>
          )}
        </div>
        <p className="dim" role="status">{fresh && describeNew(fresh)}</p>
        <Folders />
      </section>
      <div className="stack collect-side">
        {asks && internet}
        <section className="stack" aria-labelledby="knows-title">
          <h3 id="knows-title">{m.collect_analysis_of({ count: total })}</h3>
          <Coverage />
        </section>
        <section className="stack" aria-labelledby="problems-title">
          <h3 id="problems-title">{m.collect_to_do()}</h3>
          <OldAnalyses />
          <Problems />
          <GridLine onOpen={() => setGrids(true)} />
          <OfferLine />
        </section>
        {!asks && internet}
      </div>
      {dialog}
    </div>
  );
}

/** The files that are new in the folders of the library. Null until Musicky looked there. */
function useNewFiles() {
  const version = useStore((s) => s.library.version);
  const [fresh, setFresh] = useState<NewFiles | null>(null);
  useEffect(() => {
    const look = () => void api.newFiles().then(setFresh, () => undefined);
    look();
    // The person can put files there in a different program.
    addEventListener('focus', look);
    return () => removeEventListener('focus', look);
  }, [version]);
  return fresh;
}

const chooseAll = ({ folders }: NewFiles) => folders.reduce((choice, { path }) => choose(choice, path, true), NO_FOLDERS);

const NAMED = 3;

function describeNew({ files, folders }: NewFiles): string {
  if (!files) return m.collect_no_new_files();
  const names = folders.slice(0, NAMED).map((folder) => folder.name);
  const others = folders.length - names.length;
  return m.collect_new_files_in({ folders: listOf(others ? [...names, m.collect_other_folders({ count: others })] : names) });
}

const CLOSED = 'musicky.collect.closed';
/** The end of these jobs tells which files have a problem. The end of the others is only a short message. */
const hasReport = ({ job, failed }: JobStatus) => failed || job === 'analyze' || job === 'repair';

/** The analysis says so in its message. */
const hasNewTracks = ({ job, running, failed, message }: JobStatus) => job === 'analyze' && !running && !failed && JSON.stringify(message).includes('"analysis_new_tracks_ready"');

/** The job that runs now, or its report until the person closes it. */
function LastJob() {
  const job = useStore((s) => s.job);
  const [closed, setClosed] = useState(() => sessionStorage.getItem(CLOSED));
  const report = JSON.stringify(job);
  if (!job?.job || (!job.running && (!hasReport(job) || closed === report))) return null;
  const close = () => {
    sessionStorage.setItem(CLOSED, report);
    setClosed(report);
  };
  return (
    <div className="collect-job">
      <JobProgress job={job} title={JOB_TITLES[job.job]()} action={hasNewTracks(job) && <button className="go" onClick={showUntagged}>{m.collect_tag_tracks()}</button>} />
      {!job.running && (
        <button className="quiet icon" aria-label={m.app_close()} onClick={close}>
          <IconX size={18} stroke={1.75} />
        </button>
      )}
    </div>
  );
}
