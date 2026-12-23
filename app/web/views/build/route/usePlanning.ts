import { useMemo } from 'react';
import type { Graph } from '../../../../core/graph';
import { said } from '../../../../core/said';
import { routeOf } from '../../../../core/session';
import type { SessionState, Track, TrackId } from '../../../../core/types';
import { notify } from '../../../notice';
import { act, getState } from '../../../store';
import { tracksOf } from '../order';
import { createPlanning, type Planning, type Songs } from './planning';
import { m } from '../../../words';

/** The wish and the route while the person shapes them. Null when they do not. */
export function usePlanning(shaping: boolean, state: SessionState, byId: ReadonlyMap<TrackId, Track>, graph: Graph): Planning | null {
  const { phases, set, wish } = state;
  // The songs and their phases stay while only the route changes, so the planner does not prepare them again.
  const key = set.map((s) => `${s.id} ${phases.indexOf(s.phase)}`).toSorted().join();
  const songs = useMemo((): Songs => {
    const phaseOf = new Map(key.split(',').map((entry): [TrackId, number] => [entry.slice(0, entry.lastIndexOf(' ')), Number(entry.slice(entry.lastIndexOf(' ') + 1))]));
    return { pool: tracksOf([...phaseOf.keys()], byId), graph, phaseOf };
  }, [key, byId, graph]);
  return useMemo(() => (shaping ? createPlanning(wish, () => songs, keepRoute) : null), [shaping, wish, songs]);
}

function keepRoute(wish: SessionState['wish'], ids: TrackId[]) {
  const { state } = getState().session;
  if (routeOf(state.set).map((s) => s.id).join() === ids.join()) notify(m.build_best_set());
  act({ type: 'together', name: said('build_step_plan_set', { count: ids.length }), actions: [{ type: 'wish', wish }, { type: 'route', ids }] });
}
