import { useMemo } from 'react';
import type { Graph } from '../../../../core/graph';
import { count, routeOf } from '../../../../core/session';
import type { SessionState, Track, TrackId } from '../../../../core/types';
import { notify } from '../../../notice';
import { act, getState } from '../../../store';
import { tracksOf } from '../order';
import { createPlanning, type Planning, type Songs } from './planning';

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
  if (routeOf(state.set).map((s) => s.id).join() === ids.join()) notify('This is the best route for this length and this energy.');
  act({ type: 'together', name: `find a route of ${count(ids.length, 'song')}`, actions: [{ type: 'wish', wish }, { type: 'route', ids }] });
}
