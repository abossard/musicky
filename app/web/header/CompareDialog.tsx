import { useCallback } from 'react';
import { compareSets, count, otherChanges } from '../../core/session';
import type { SetItem, Snapshot, TrackId } from '../../core/types';
import { Canvas } from '../Canvas';
import { Dialog } from '../Dialog';
import { drawStrip } from '../draw/strip';
import { notify } from '../notice';
import { act, useStore } from '../store';
import { when } from './when';

/** What changed between a snapshot and now, and the way back to the snapshot. */
export function CompareDialog({ snapshot, onClose }: { snapshot: Snapshot; onClose: () => void }) {
  const now = useStore((s) => s.session.state);
  const before = snapshot.state;
  const difference = compareSets(before.set, now.set);
  const { added, removed, phaseChanged, asideChanged } = difference;
  // A track with a new phase also has a new place. It is in the list one time.
  const moved = difference.moved.filter((id) => !phaseChanged.includes(id));
  const others = otherChanges(before, now);
  const sameSet = !(added.length + removed.length + moved.length + phaseChanged.length + asideChanged.length);
  const place = (set: SetItem[], id: TrackId) => set.findIndex((s) => s.id === id) + 1;
  const phase = (set: SetItem[], id: TrackId) => set.find((s) => s.id === id)!.phase;

  const goBack = () => {
    act({ type: 'restore', state: before, name: snapshot.name });
    onClose();
    notify(`The session is at “${snapshot.name}” again. Undo goes back to your last state.`);
  };

  return (
    <Dialog title={`Changes since “${snapshot.name}”`} onClose={onClose} wide={!sameSet}>
      <div className="stack compare">
        <div className="compare-head">
          <p>
            You saved this snapshot {when(snapshot.created)} with {count(before.set.length, 'track')}. The set has {count(now.set.length, 'track')} now.
            {sameSet && (others.length ? ' The tracks, their order, and their phases are the same.' : ' Nothing is different.')}
            {others.length > 0 && ` ${sameSet ? 'You' : 'You also'} changed ${new Intl.ListFormat('en').format(others)}.`}
          </p>
          <button className="go" disabled={sameSet && !others.length} onClick={goBack}>Return to this snapshot</button>
        </div>
        <div className="compare-parts">
          <Part title={`${count(added.length, 'track')} added`} ids={added} text={(id) => `place ${place(now.set, id)}, ${phase(now.set, id)}`} />
          <Part title={`${count(removed.length, 'track')} removed`} ids={removed} text={(id) => `was at place ${place(before.set, id)}, ${phase(before.set, id)}`} />
          <Part title={`${count(moved.length, 'track')} moved`} ids={moved} text={(id) => `from place ${place(before.set, id)} to ${place(now.set, id)}`} />
          <Part title={`${count(phaseChanged.length, 'track')} in a different phase`} ids={phaseChanged} text={(id) => `from ${phase(before.set, id)} to ${phase(now.set, id)}, now at place ${place(now.set, id)}`} />
          <Part title={`${count(asideChanged.length, 'track')} on or off the route`} ids={asideChanged} text={(id) => (now.set.find((s) => s.id === id)!.aside ? 'aside now' : 'on the route now')} />
        </div>
      </div>
    </Dialog>
  );
}

function Part({ title, ids, text }: { title: string; ids: TrackId[]; text: (id: TrackId) => string }) {
  if (!ids.length) return null;
  return (
    <section>
      <h3>{title}</h3>
      <ul className="list">
        {ids.map((id) => <Change key={id} id={id} text={text(id)} />)}
      </ul>
    </section>
  );
}

function Change({ id, text }: { id: TrackId; text: string }) {
  const track = useStore((s) => s.byId.get(id));
  const draw = useCallback((canvas: HTMLCanvasElement) => track && drawStrip(canvas, track), [track]);
  return (
    <li className="change">
      <Canvas draw={draw} aria-hidden />
      <span>
        <span className="cut">{track?.title ?? 'This track is not in your library now'}</span>
        <small className="cut">{track?.artist ? `${text} · ${track.artist}` : text}</small>
      </span>
    </li>
  );
}
