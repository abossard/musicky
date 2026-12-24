import { useEffect, useMemo, useState } from 'react';
import { clock } from '../../../core/bars';
import { lengthOf, timesOf } from '../../../core/route';
import { said } from '../../../core/said';
import { routeOf } from '../../../core/session';
import type { SessionState, TrackId } from '../../../core/types';
import { act, getState, load, useStore } from '../../store';
import { draftPool, draftSet } from './draft';
import './DraftForm.css';
import { Evening } from './route/Evening';
import { LengthSlider } from './route/LengthSlider';
import { createPlanning, usePlan } from './route/planning';
import { m } from '../../words';

/** Asks for the length and the energy, and shows the first set from the folders of the session while the person changes them. */
export function DraftForm({ onDone }: { onDone?: () => void }) {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const state = useStore((s) => s.session.state);
  const { tracks: pool, otherTempo } = useMemo(() => draftPool(tracks, state), [tracks, state]);
  const [planning] = useState(() => createPlanning(getState().session.state.wish, () => ({ pool: draftPool(getState().tracks, getState().session.state).tracks, graph: getState().graph })));
  useEffect(() => planning.another(routeOf(getState().session.state.set).map((s) => s.id)), [planning]);
  const { route, wish } = usePlan(planning);
  // The picture shows the draft as a set of its own.
  const drafted = useMemo((): SessionState => ({ ...state, set: draftSet(route ?? [], state.phases) }), [state, route]);
  const length = lengthOf(timesOf((route ?? []).flatMap((id: TrackId) => byId.get(id) ?? []), graph));

  const summary = { count: route?.length ?? 0, time: clock(length), pool: pool.length };

  const submit = () => {
    if (!route) return;
    act({ type: 'together', name: said('build_step_draft_set', { count: route.length }), actions: [{ type: 'wish', wish }, { type: 'replaceSet', set: draftSet(route, state.phases) }] });
    load(route[0]);
    onDone?.();
  };

  return (
    <div className="draft">
      <LengthSlider planning={planning} />
      <Evening state={drafted} byId={byId} graph={graph} focus={null} pool={pool} planning={planning} onSong={() => undefined} onPhase={() => undefined} />
      <small aria-live="polite">
        {!pool.length ? m.build_draft_no_tracks() : !route ? m.build_selecting_tracks() : state.scope.length ? m.build_draft_from_folders({ ...summary, folders: state.scope.length }) : m.build_draft_from_all(summary)}
        {route != null && otherTempo > 0 && <> {m.build_draft_other_tempo({ count: otherTempo })}</>}
      </small>
      <button className="go" disabled={!route?.length} onClick={submit}>{m.build_draft_set()}</button>
    </div>
  );
}
