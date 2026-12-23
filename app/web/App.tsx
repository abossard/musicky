import type { ComponentType } from 'react';
import { count } from '../core/session';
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
        <p style={{ padding: 40 }}>{status === 'loading' ? 'Musicky loads your library.' : 'Musicky cannot load the library. Look at the message, then reload the page.'}</p>
      )}
      <Notice />
    </div>
  );
}

/** One short message at a time. A server that does not answer is the message that stays. */
function Notice() {
  const notice = useNotice();
  const unsaved = useStore((s) => s.unsaved);
  const { text, failed } = notice ?? { text: `Musicky does not answer. ${count(unsaved, 'change is', 'changes are')} not saved yet. This page tries again.`, failed: true };
  if (!notice && !unsaved) return null;
  return <div className={`notice${failed ? ' failed' : ''}`} role={failed ? 'alert' : 'status'}>{text}</div>;
}
