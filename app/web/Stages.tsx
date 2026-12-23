import type { JobName } from '../core/types';
import { count } from '../core/session';
import { goTo, useStore, VIEWS, type State, type View } from './store';

const JOBS: Record<JobName, string> = { analyze: 'new music', repair: 'repair', waves: 'waveforms', map: 'map', dropdetector: 'drops', allin1: 'sections', tune: 'learning', round: 'questions' };

function collectStatus({ job, tracks }: State): string {
  if (!job?.running || !job.job) return count(tracks.length, 'track');
  return job.progress == null ? JOBS[job.job] : `${JOBS[job.job]} ${Math.round(job.progress * 100)}%`;
}

const STAGES: Record<View, { name: string; status: (s: State) => string }> = {
  collect: { name: 'Collect', status: collectStatus },
  explore: { name: 'Explore', status: (s) => count(s.groups.length, 'group') },
  check: { name: 'Check', status: (s) => `${s.library.coverage.withAnswers} checked` },
  build: { name: 'Build', status: (s) => `${s.session.state.set.length} in set` },
  export: { name: 'Export', status: () => 'MP3, VirtualDJ' },
};

function Stage({ view }: { view: View }) {
  const current = useStore((s) => s.view === view);
  const status = useStore(STAGES[view].status);
  return (
    <button aria-current={current} onClick={() => goTo(view)}>
      <strong>{STAGES[view].name}</strong>
      <span className="cut">{status}</span>
      {view === 'collect' && <Working />}
    </button>
  );
}

/** A thin line while Musicky works on the library. It is the only sign of a job outside of Collect. */
function Working() {
  const share = useStore((s) => (s.job?.running ? (s.job.progress ?? 'unknown') : null));
  if (share == null) return null;
  return <i className="stage-work" data-open={share === 'unknown' || undefined} style={{ width: share === 'unknown' ? undefined : `${share * 100}%` }} />;
}

/** The five steps, from the folder to the finished set. */
export function Stages() {
  return (
    <nav className="stages" aria-label="Steps">
      {VIEWS.map((view) => <Stage key={view} view={view} />)}
    </nav>
  );
}
