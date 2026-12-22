import type { ComponentType } from 'react';
import { Deck } from './Deck';
import { Header } from './Header';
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
  const notice = useStore((s) => s.notice);
  const Content = CONTENT[view];
  return (
    <div className="app">
      {status === 'ready' ? (
        <>
          <Header />
          <main><Content /></main>
          <Deck />
        </>
      ) : (
        <p style={{ padding: 40 }}>{status === 'loading' ? 'Musicky loads your library.' : 'Musicky cannot load the library. Look at the message, then reload the page.'}</p>
      )}
      {notice && <div className={`notice${notice.failed ? ' failed' : ''}`} role={notice.failed ? 'alert' : 'status'}>{notice.text}</div>}
    </div>
  );
}
