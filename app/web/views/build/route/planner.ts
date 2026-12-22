import type { Graph } from '../../../../core/graph';
import type { RouteWish } from '../../../../core/route';
import type { Track, TrackId } from '../../../../core/types';
import { notify } from '../../../notice';
import type { Question } from './planner.worker';

/*
 * Finds a route beside the page, so a drag of the energy line loses no frame.
 * The worker has one question at a time. A newer question takes the place of the one that waits, because only the newest wish counts.
 */

interface Asked {
  pool: Track[];
  graph: Graph;
  wish: RouteWish;
  answer(route: TrackId[] | null): void;
}

let worker: Worker | null = null;
let present: Asked | null = null;
let waiting: Asked | null = null;
/** The songs that the worker has. */
let known: Pick<Asked, 'pool' | 'graph'> | null = null;

function ask(asked: Asked) {
  present = asked;
  const { pool, graph, wish } = asked;
  const question: Question = { wish };
  if (known?.pool !== pool || known.graph !== graph) question.songs = { pool, links: graph.links };
  known = { pool, graph };
  worker ??= start();
  worker.postMessage(question);
}

function start(): Worker {
  const made = new Worker(new URL('./planner.worker.ts', import.meta.url), { type: 'module' });
  const done = (route: TrackId[] | null) => {
    present?.answer(route);
    present = null;
    const next = waiting;
    waiting = null;
    if (next) ask(next);
  };
  made.onmessage = ({ data }: MessageEvent<TrackId[]>) => done(data);
  made.onerror = (event) => {
    console.error(event);
    notify('Musicky cannot find a route now. Reload the page and try again.', true);
    done(null);
  };
  return made;
}

/** The songs of the route, in order. Null: a newer question came before the answer, or there is no answer. */
export const planRoute = (pool: Track[], graph: Graph, wish: RouteWish) =>
  new Promise<TrackId[] | null>((answer) => {
    const asked = { pool, graph, wish, answer };
    if (!present) return ask(asked);
    waiting?.answer(null);
    waiting = asked;
  });
