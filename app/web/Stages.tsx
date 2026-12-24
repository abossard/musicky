import { routeOf } from '../core/session';
import type { JobName } from '../core/types';
import { goTo, useStore, VIEWS, type State, type View } from './store';
import { m, percentText } from './words';

const JOBS: Record<JobName, () => string> = {
  analyze: m.app_job_analyze,
  repair: m.app_job_repair,
  waves: m.app_job_waves,
  map: m.app_job_map,
  dropdetector: m.app_job_dropdetector,
  allin1: m.app_job_allin1,
  tune: m.app_job_tune,
  round: m.app_job_round,
};

function collectStatus({ job, tracks }: State): string {
  if (!job?.running || !job.job) return m.app_files({ count: tracks.length });
  const name = JOBS[job.job]();
  return job.progress == null ? name : m.app_job_progress({ job: name, percent: percentText(job.progress) });
}

export const STAGES: Record<View, { name: () => string; status: (s: State) => string }> = {
  collect: { name: m.app_step_collect, status: collectStatus },
  explore: { name: m.app_step_explore, status: (s) => m.app_tags({ count: s.tagCount }) },
  check: { name: m.app_step_check, status: (s) => m.app_answered({ count: s.library.coverage.withAnswers }) },
  build: { name: m.app_step_build, status: (s) => m.app_tracks({ count: routeOf(s.session.state.set).length }) },
  export: { name: m.app_step_export, status: () => m.app_export_targets() },
};

function Stage({ view }: { view: View }) {
  const current = useStore((s) => s.view === view);
  const status = useStore(STAGES[view].status);
  return (
    <button aria-current={current} onClick={() => goTo(view)}>
      <strong>{STAGES[view].name()}</strong>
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
    <nav className="stages" aria-label={m.app_steps()}>
      {VIEWS.map((view) => <Stage key={view} view={view} />)}
    </nav>
  );
}
