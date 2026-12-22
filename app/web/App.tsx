import type { ComponentType } from 'react';
import { Deck } from './Deck';
import { Header } from './Header';
import { goTo, useStore, VIEWS, type State, type View } from './store';
import { Build } from './views/Build';
import { Check } from './views/Check';
import { Collect } from './views/Collect';
import { Explore } from './views/Explore';
import { Export } from './views/Export';

const STAGES: Record<View, { name: string; view: ComponentType; status: (s: State) => string }> = {
  collect: { name: 'Collect', view: Collect, status: (s) => (s.job?.running ? 'working' : `${s.tracks.length} tracks`) },
  explore: { name: 'Explore', view: Explore, status: (s) => `${s.groups.length} sound groups` },
  check: { name: 'Check', view: Check, status: (s) => `${s.library.coverage.withAnswers} tracks checked` },
  build: { name: 'Build', view: Build, status: (s) => `${s.session.state.set.length} tracks in set` },
  export: { name: 'Export', view: Export, status: () => 'MP3 and VirtualDJ' },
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

export function App() {
  const status = useStore((s) => s.status);
  const view = useStore((s) => s.view);
  const notice = useStore((s) => s.notice);
  const View = STAGES[view].view;
  return (
    <div className="app">
      {status === 'ready' ? (
        <>
          <Header />
          <nav className="stages" aria-label="Steps">
            {VIEWS.map((v) => <Stage key={v} view={v} />)}
          </nav>
          <main style={{ minHeight: 0 }}><View /></main>
          <Deck />
        </>
      ) : (
        <p style={{ padding: 40 }}>{status === 'loading' ? 'Musicky loads your library.' : 'Musicky cannot load the library. Look at the message, then reload the page.'}</p>
      )}
      {notice && <div className={`notice${notice.failed ? ' failed' : ''}`} role={notice.failed ? 'alert' : 'status'}>{notice.text}</div>}
    </div>
  );
}
