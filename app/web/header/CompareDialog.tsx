import { useCallback } from 'react';
import { compareSets, otherChanges, routeOf } from '../../core/session';
import type { SetItem, Snapshot, TrackId } from '../../core/types';
import { Canvas } from '../Canvas';
import { Dialog } from '../Dialog';
import { notify } from '../notice';
import { act, useStore } from '../store';
import { drawStrip } from '../wave';
import { when } from './when';
import { listOf, m, textOf } from '../words';

/** What changed between a snapshot and now, and the way back to the snapshot. */
export function CompareDialog({ snapshot, onClose }: { snapshot: Snapshot; onClose: () => void }) {
  const now = useStore((s) => s.session.state);
  const before = snapshot.state;
  const all = compareSets(before.set, now.set);
  const set = compareSets(routeOf(before.set), routeOf(now.set));
  const item = (items: SetItem[], id: TrackId) => items.find((s) => s.id === id);
  // A track that moved between the set and the crate is only in the list of the crate.
  const added = set.added.filter((id) => all.added.includes(id));
  const removed = set.removed.filter((id) => all.removed.includes(id));
  const crate = [...all.asideChanged, ...all.added.filter((id) => item(now.set, id)!.aside), ...all.removed.filter((id) => item(before.set, id)!.aside)];
  const { phaseChanged } = all;
  // A track with a new phase also has a new place. It is in the list one time.
  const moved = set.moved.filter((id) => !phaseChanged.includes(id));
  const others = otherChanges(before, now);
  const sameSet = !(added.length + removed.length + moved.length + phaseChanged.length + crate.length);
  const place = (items: SetItem[], id: TrackId) => routeOf(items).findIndex((s) => s.id === id) + 1;
  const phase = (items: SetItem[], id: TrackId) => item(items, id)!.phase;
  const phaseText = (id: TrackId) => {
    const phases = { from: phase(before.set, id), to: phase(now.set, id) };
    return item(now.set, id)!.aside ? m.app_from_phase_in_crate(phases) : m.app_from_phase({ ...phases, position: place(now.set, id) });
  };
  const crateText = (id: TrackId) => {
    const present = item(now.set, id);
    if (!present) return m.app_removed_from_crate();
    return present.aside ? m.app_now_in_crate() : m.app_now_in_set();
  };

  const also = sameSet ? 'no' : 'yes';

  const goBack = () => {
    act({ type: 'restore', state: before, name: snapshot.name });
    onClose();
    notify(m.app_restored({ name: snapshot.name }));
  };

  return (
    <Dialog title={m.app_compare_title({ name: snapshot.name })} onClose={onClose} wide={!sameSet}>
      <div className="stack compare">
        <div className="compare-head">
          <p>
            {m.app_compare_counts({ when: when(snapshot.created), before: routeOf(before.set).length, now: routeOf(now.set).length })}
            {sameSet && <> {others.length ? m.app_compare_same_set() : m.app_compare_identical()}</>}
            {others.length > 0 && <> {m.app_compare_edited({ also, list: listOf(others.map(textOf)) })}</>}
          </p>
          <button className="go" disabled={sameSet && !others.length} onClick={goBack}>{m.app_restore_snapshot()}</button>
        </div>
        <div className="compare-parts">
          <Part title={m.app_compare_added({ count: added.length })} ids={added} text={(id) => m.app_at_position({ position: place(now.set, id), phase: phase(now.set, id) })} />
          <Part title={m.app_compare_removed({ count: removed.length })} ids={removed} text={(id) => m.app_was_at_position({ position: place(before.set, id), phase: phase(before.set, id) })} />
          <Part title={m.app_compare_moved({ count: moved.length })} ids={moved} text={(id) => m.app_from_position({ from: place(before.set, id), to: place(now.set, id) })} />
          <Part title={m.app_compare_phase({ count: phaseChanged.length })} ids={phaseChanged} text={phaseText} />
          <Part title={m.app_compare_crate({ count: crate.length })} ids={crate} text={crateText} />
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
        <span className="cut">{track?.title ?? m.app_not_in_library()}</span>
        <small className="cut">{[text, track?.artist].filter(Boolean).join(' · ')}</small>
      </span>
    </li>
  );
}
