import { useState } from 'react';
import { api } from '../api';
import { attempt } from '../notice';
import { Rich } from '../Rich';
import { useStore } from '../store';
import { m } from '../words';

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
      <section className="artist-online asks" aria-label={m.artist_online()}>
        <p>
          <Rich text={m.artist_online_ask()} parts={{ b: (inside) => <strong>{inside}</strong> }} />
        </p>
        <div className="row">
          <button onClick={() => answer(true)}>{m.artist_online_yes()}</button>
          <button className="quiet" onClick={() => answer(false)}>{m.artist_online_no()}</button>
        </div>
      </section>
    );
  }
  return (
    <section className="artist-online" aria-label={m.artist_online()}>
      <small>{!allowed ? m.artist_online_off() : open ? m.artist_online_searching({ count: open }) : m.artist_online_on()}</small>
      <button className="quiet" onClick={() => (allowed ? allow(false) : setAsks(true))}>{allowed ? m.artist_online_turn_off() : m.artist_online_turn_on()}</button>
    </section>
  );
}
