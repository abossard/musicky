import type { ComponentType } from 'react';
import { Artists } from './artist';
import { Deck } from './Deck';
import { Header } from './Header';
import { NoMusic } from './NoMusic';
import { useNotice } from './notice';
import { Safe } from './Safe';
import { useStore, type View } from './store';
import { Build } from './views/Build';
import { Check } from './views/Check';
import { Collect } from './views/Collect';
import { Explore } from './views/Explore';
import { Export } from './views/Export';
import { m } from './words';

const CONTENT: Record<View, ComponentType> = { collect: Collect, explore: Explore, check: Check, build: Build, export: Export };

export function App() {
  const status = useStore((s) => s.status);
  const view = useStore((s) => s.view);
  const isEmpty = useStore((s) => s.status === 'ready' && !s.library.tracks.length);
  const Content = CONTENT[view];
  return (
    <div className="app">
      {status === 'ready' ? (
        <>
          <Header />
          <main><Safe key={view}>{isEmpty && view !== 'collect' ? <NoMusic step={view} /> : <Content />}</Safe></main>
          <Safe><Artists /></Safe>
          <Safe><Deck /></Safe>
        </>
      ) : (
        <p style={{ padding: 40 }}>{status === 'loading' ? m.app_loading() : m.app_load_failed()}</p>
      )}
      <Notice />
    </div>
  );
}

/** One short message at a time. A server that does not answer is the message that stays. */
function Notice() {
  const notice = useNotice();
  const unsaved = useStore((s) => s.unsaved);
  const { text, failed } = notice ?? { text: m.app_unsaved({ count: unsaved }), failed: true };
  if (!notice && !unsaved) return null;
  return <div className={`notice${failed ? ' failed' : ''}`} role={failed ? 'alert' : 'status'}>{text}</div>;
}
