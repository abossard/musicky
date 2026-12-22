import { useEffect, useMemo, useState } from 'react';
import { clock } from '../../../core/bars';
import { lengthOf, timesOf } from '../../../core/route';
import { count } from '../../../core/session';
import type { SessionState, TrackId } from '../../../core/types';
import { notify } from '../../notice';
import { act, getState, load, useStore } from '../../store';
import { draftPool, draftSet } from './draft';
import './DraftForm.css';
import { Evening } from './route/Evening';
import { LengthSlider } from './route/LengthSlider';
import { createPlanning, usePlan } from './route/planning';

/** Asks for the length and the energy, and shows the first set from the folders of the session while the person changes them. */
export function DraftForm({ onDone }: { onDone?: () => void }) {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const state = useStore((s) => s.session.state);
  const pool = useMemo(() => draftPool(tracks, state), [tracks, state]);
  const [planning] = useState(() => createPlanning(getState().session.state.wish, () => ({ pool: draftPool(getState().tracks, getState().session.state), graph: getState().graph })));
  useEffect(() => planning.another(), [planning]);
  const { route, wish } = usePlan(planning);
  // The picture shows the draft as a set of its own.
  const drafted = useMemo((): SessionState => ({ ...state, set: draftSet(route ?? [], state.phases) }), [state, route]);
  const length = lengthOf(timesOf((route ?? []).flatMap((id: TrackId) => byId.get(id) ?? []), graph));

  const submit = () => {
    if (!route?.length) return notify('Musicky found no songs for a set. Add folders in Collect.', true);
    act({ type: 'together', name: `draft a set of ${count(route.length, 'song')}`, actions: [{ type: 'wish', wish }, { type: 'replaceSet', set: draftSet(route, state.phases) }] });
    load(route[0]);
    onDone?.();
  };

  return (
    <div className="draft">
      <LengthSlider planning={planning} />
      <Evening state={drafted} byId={byId} graph={graph} focus={null} pool={pool} planning={planning} onSong={() => undefined} onPhase={() => undefined} />
      <small aria-live="polite">
        {!pool.length ? 'There are no songs in your folders. Choose different folders in Collect.' : route ? `${count(route.length, 'song')}, ${clock(length)}, from ${count(pool.length, 'song')} in ${state.scope.length ? count(state.scope.length, 'folder') : 'all folders'}.` : 'Musicky looks for songs.'}
      </small>
      <button className="go" disabled={!pool.length} onClick={submit}>Draft a set for me</button>
    </div>
  );
}
