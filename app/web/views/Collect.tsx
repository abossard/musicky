import { IconFolderPlus, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../core/session';
import { useStore } from '../store';
import './Collect.css';
import { Coverage } from './collect/Coverage';
import { FolderBrowser } from './collect/FolderBrowser';
import { Folders } from './collect/Folders';
import { JobProgress } from './collect/JobProgress';
import { JOB_TITLES } from './collect/jobs';
import { Problems } from './collect/Problems';

/** The music of the person: which folders the session uses, what Musicky knows, and what to put in order. */
export function Collect() {
  const total = useStore((s) => s.library.tracks.length);
  const busy = useStore((s) => s.job?.running ?? false);
  const [adding, setAdding] = useState(false);
  const browser = adding && <FolderBrowser onClose={() => setAdding(false)} />;
  const add = (text: string) => (
    <button className="go" disabled={busy} onClick={() => setAdding(true)}>
      <IconFolderPlus size={18} stroke={1.75} />
      {text}
    </button>
  );

  if (!total) {
    return (
      <>
        <div className="view collect-first">
          {busy ? (
            <>
              <h2>Musicky listens to your music</h2>
              <p>The first tracks show here when they are ready. You can do other work now.</p>
            </>
          ) : (
            <>
              <h2>Choose your music folder</h2>
              <p>Musicky listens to each MP3 file. It finds the beats, the drops, and the tracks that sound similar. Your files do not change.</p>
              {add('Choose a folder')}
            </>
          )}
          <LastJob />
        </div>
        {browser}
      </>
    );
  }
  return (
    <div className="view collect">
      <LastJob />
      <section className="stack" aria-labelledby="folders-title">
        <div className="row collect-head">
          <h2 id="folders-title">Your music</h2>
          <span className="push">{add('Add music')}</span>
        </div>
        <Folders />
      </section>
      <div className="stack collect-side">
        <section className="stack" aria-labelledby="knows-title">
          <h3 id="knows-title">What Musicky knows about {count(total, 'track')}</h3>
          <Coverage />
        </section>
        <section className="stack" aria-labelledby="problems-title">
          <h3 id="problems-title">For you to do</h3>
          <Problems />
        </section>
      </div>
      {browser}
    </div>
  );
}

/** The job that runs now, or the end of the last one until the person closes it. */
function LastJob() {
  const job = useStore((s) => s.job);
  const [closed, setClosed] = useState<typeof job>(null);
  if (!job?.job || job === closed) return null;
  return (
    <div className="collect-job">
      <JobProgress job={job} title={JOB_TITLES[job.job]} />
      {!job.running && (
        <button className="quiet icon" aria-label="Close" onClick={() => setClosed(job)}>
          <IconX size={18} stroke={1.75} />
        </button>
      )}
    </div>
  );
}
