import { goTo, useStore, VIEWS, type State, type View } from './store';

const STAGES: Record<View, { name: string; status: (s: State) => string }> = {
  collect: { name: 'Collect', status: (s) => (s.job?.running ? 'working' : `${s.tracks.length} tracks`) },
  explore: { name: 'Explore', status: (s) => `${s.groups.length} groups` },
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
    </button>
  );
}

/** The five steps, from the folder to the finished set. */
export function Stages() {
  return (
    <nav className="stages" aria-label="Steps">
      {VIEWS.map((view) => <Stage key={view} view={view} />)}
    </nav>
  );
}
