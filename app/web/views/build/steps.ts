import { linkId, newLink, type Graph } from '../../../core/graph';
import { routeOf } from '../../../core/session';
import type { Action, OneAction, SessionState, TrackId } from '../../../core/types';
import type { Said } from '../../../core/said';

/* What the person does with a pair of songs: "this one, then that one". Calculations only. */

/** From one song into the next one. */
export interface Pair {
  from: TrackId;
  to: TrackId;
}

const idsOf = ({ set }: Pick<SessionState, 'set'>) => routeOf(set).map((s) => s.id);

/** The route goes from one song directly into the other one. The songs between them go aside, and a song that was before comes after. */
export function routeThrough(state: SessionState, { from, to }: Pair): TrackId[] {
  const route = withSong(state, from);
  const [at, next] = [route.indexOf(from), route.indexOf(to)];
  if (next > at) return [...route.slice(0, at + 1), ...route.slice(next)];
  const rest = route.filter((id) => id !== to);
  return rest.toSpliced(rest.indexOf(from) + 1, 0, to);
}

/** The route with one more song: at the end of its phase. */
function withSong(state: SessionState, id: TrackId): TrackId[] {
  const route = idsOf(state);
  if (route.includes(id)) return route;
  const phaseOf = (song: TrackId) => state.phases.indexOf(state.set.find((s) => s.id === song)?.phase ?? '');
  const after = route.filter((other) => phaseOf(other) <= phaseOf(id)).length;
  return route.toSpliced(after, 0, id);
}

const isNext = (state: SessionState, { from, to }: Pair) => {
  const route = idsOf(state);
  return route.includes(from) && route[route.indexOf(from) + 1] === to;
};

/** Null when the route goes there already. */
export function goThere(state: SessionState, pair: Pair): Action | null {
  return isNext(state, pair) ? null : { type: 'route', ids: routeThrough(state, pair) };
}

/** Link the songs and go on into the second one. At the end of the route, the route goes on too. A new song comes into the set. Null when all of this is done. */
export function linkAndGoOn(state: SessionState, graph: Graph, { from, to }: Pair, name: Said): Action | null {
  const actions: OneAction[] = [];
  if (!graph.link(from, to)) actions.push({ type: 'link', link: newLink(from, to) });
  const route = idsOf(state);
  const inSet = state.set.some((s) => s.id === to);
  if (route.at(-1) === from && !route.includes(to)) actions.push({ type: 'route', ids: [...route, to] });
  else if (!inSet) actions.push(addAfter(state, from, to, true));
  return actions.length ? { type: 'together', name, actions } : null;
}

/** A new song directly after another one. It is on the route when the other one is. */
export function addAfter(state: SessionState, from: TrackId, id: TrackId, aside = false): OneAction {
  const at = idsOf(state).indexOf(from);
  const phase = state.set.find((s) => s.id === from)?.phase;
  return at < 0 || aside ? { type: 'add', ids: [id], at: at < 0 ? undefined : at + 1, phase, aside: true } : { type: 'add', ids: [id], at: at + 1, phase };
}

/** The steps of the route that have no link, so nobody heard them yet. */
export function openSteps(state: Pick<SessionState, 'set'>, graph: Graph): Pair[] {
  const route = idsOf(state);
  return route.slice(1).flatMap((to, i) => (graph.link(route[i], to) ? [] : [{ from: route[i], to }]));
}

export const samePair = (a: Pair | null | undefined, b: Pair | null | undefined) => a === b || (!!a && !!b && linkId(a.from, a.to) === linkId(b.from, b.to));
