import { useSyncExternalStore } from 'react';
import type { Graph } from '../../../../core/graph';
import type { Track, TrackId, Wish } from '../../../../core/types';
import { planRoute } from './planner';

/** The songs that a route can use. */
export interface Songs {
  pool: Track[];
  graph: Graph;
  /** The phase of each song, from 0. Without it, a song can be everywhere. */
  phaseOf?: ReadonlyMap<TrackId, number>;
}

/** The wish that the person shapes now, and the route that follows it. */
export interface Plan {
  wish: Wish;
  /** Null until the first answer: the present route is still the one. */
  route: TrackId[] | null;
}

/** The person shapes the wish, and the route follows without waiting for React. */
export interface Planning {
  now(): Plan;
  subscribe(listener: () => void): () => void;
  /** With `isDone`, the gesture is at its end, so the route stays when it is there. */
  shape(change: Partial<Wish>, isDone: boolean): void;
  /** A route for the same wish that is not the present one, and none of the ones before it. */
  another(present: TrackId[]): void;
}

/** The routes that the person had for the present wish. A plan ends when its route is in the set, so they are not a part of it. */
let seen: TrackId[][] = [];

/** With `keep`, the end of each gesture keeps the route, so the plan is empty again. */
export function createPlanning(wish: Wish, songs: () => Songs, keep?: (wish: Wish, route: TrackId[]) => void): Planning {
  let plan: Plan = { wish, route: null };
  const listeners = new Set<() => void>();
  const update = (change: Partial<Plan>) => {
    plan = { ...plan, ...change };
    listeners.forEach((f) => f());
  };

  async function find(isDone: boolean) {
    const { pool, graph, phaseOf } = songs();
    const asked = plan.wish;
    const route = await planRoute(pool, graph, { length: asked.minutes * 60, energy: asked.energy, phaseOf, not: seen });
    if (!route) return;
    update({ route });
    if (!keep || !isDone || plan.wish !== asked) return;
    keep(asked, route);
    update({ route: null });
  }

  return {
    now: () => plan,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    shape(change, isDone) {
      seen = [];
      update({ wish: { ...plan.wish, ...change } });
      void find(isDone);
    },
    another(present) {
      seen = [...seen, present];
      void find(true);
    },
  };
}

const NO_PLAN = { wish: { minutes: 0, energy: [] }, route: null };
const NEVER = () => () => undefined;
/** The plan now. Without planning, there is no route and no wish. */
export const usePlan = (planning: Planning | null) => useSyncExternalStore(planning?.subscribe ?? NEVER, planning?.now ?? (() => NO_PLAN));
