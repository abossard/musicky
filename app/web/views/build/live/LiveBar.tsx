import { IconPlayerStopFilled, IconPlayerTrackNextFilled, IconRoute, IconX } from '@tabler/icons-react';
import { useEffect, useRef } from 'react';
import { clock } from '../../../../core/bars';
import type { Graph } from '../../../../core/graph';
import { count } from '../../../../core/session';
import type { Track, TrackId } from '../../../../core/types';
import { Cover } from '../../../Cover';
import { act } from '../../../store';
import { close, refresh, secondsLeft, stop, take, useLive } from './live';
import './LiveBar.css';

interface LiveBarProps {
  byId: ReadonlyMap<TrackId, Track>;
  graph: Graph;
  /** The present route. */
  route: TrackId[];
}

const SHOWN = 12;

/** What plays, what comes next, and the way that was played. After the end, the person can keep this way as the route. */
export function LiveBar({ byId, graph, route }: LiveBarProps) {
  const live = useLive((s) => s.live);
  const coming = useLive((s) => s.coming);
  // The person changes the route or a link while the music plays.
  useEffect(refresh, [byId, graph, route]);
  if (live.is === 'off') return null;
  const songs = live.trail.flatMap((id) => byId.get(id) ?? []);
  const present = songs.at(-1);
  const into = byId.get(coming?.to ?? '');
  const isIn = coming != null && coming.from !== present?.id;
  return (
    <section className="live" aria-label="Live">
      <ol className="live-trail" aria-label="The way that was played">
        {songs.slice(-SHOWN).map((t) => <li key={t.id} title={t.title}><Cover id={t.id} size={36} /></li>)}
      </ol>
      {live.is === 'on' ? (
        <>
          <p className="live-now cut" aria-live="polite">
            <strong>{present?.title}</strong>
            {into ? <span>, then <strong>{into.title}</strong> {isIn ? '' : <>in <Countdown /></>}</span> : <span>, the last song of the route</span>}
          </p>
          {into && live.taken !== into.id && <button onClick={() => take(into.id)} title="It comes at the next phrase of 8 bars"><IconPlayerTrackNextFilled size={18} />Now</button>}
          <button onClick={stop}><IconPlayerStopFilled size={18} />Stop</button>
        </>
      ) : (
        <>
          <p className="live-now cut">You played {count(songs.length, 'song')}.</p>
          <button
            className="go"
            onClick={() => {
              act({ type: 'route', ids: live.trail });
              close();
            }}
          >
            <IconRoute size={18} stroke={1.75} />Keep this way as the route
          </button>
          <button className="quiet icon" onClick={close} aria-label="Close" title="Close"><IconX size={18} stroke={1.75} /></button>
        </>
      )}
    </section>
  );
}

/** The time until the change, without a render for each second. */
function Countdown() {
  const text = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const show = () => {
      const left = secondsLeft();
      const now = left == null ? 'a moment' : clock(left);
      if (text.current && text.current.textContent !== now) text.current.textContent = now;
    };
    show();
    const timer = setInterval(show, 250);
    return () => clearInterval(timer);
  }, []);
  return <span ref={text} />;
}
