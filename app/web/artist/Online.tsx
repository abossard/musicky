import { useState } from 'react';
import { count } from '../../core/session';
import { api } from '../api';
import { attempt } from '../notice';
import { useStore } from '../store';

const allow = (allowed: boolean) => void attempt(() => api.allowOnline(allowed));

/** The one question before Musicky asks other computers, and later the switch. */
export function Online() {
  const { allowed, open } = useStore((s) => s.online);
  const [asks, setAsks] = useState(false);
  if (allowed === null || asks) {
    const answer = (yes: boolean) => {
      setAsks(false);
      allow(yes);
    };
    return (
      <section className="artist-online question" aria-label="Pictures and texts from the internet">
        <p>
          <strong>Do you want pictures and texts?</strong> Musicky asks Deezer and Wikipedia for pictures and texts. It sends only the names of artists and songs, and the public number of a recording.
        </p>
        <div className="row">
          <button onClick={() => answer(true)}>Yes, ask them</button>
          <button className="quiet" onClick={() => answer(false)}>No</button>
        </div>
      </section>
    );
  }
  return (
    <section className="artist-online" aria-label="Pictures and texts from the internet">
      <small>{!allowed ? 'Musicky does not ask for pictures and texts.' : open ? `Musicky looks for real artwork. ${count(open, 'song')} to go.` : 'Musicky asks Deezer and Wikipedia for pictures and texts.'}</small>
      <button className="quiet" onClick={() => (allowed ? allow(false) : setAsks(true))}>{allowed ? 'Turn off' : 'Turn on'}</button>
    </section>
  );
}
