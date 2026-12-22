import { graphOf, type Graph, type Link } from '../../../../core/graph';
import { findRoute, type RouteWish } from '../../../../core/route';
import type { Track, TrackId } from '../../../../core/types';

/** The songs come only when they changed. */
export interface Question {
  songs?: { pool: Track[]; links: Link[] };
  wish: RouteWish;
}

let pool: Track[] = [];
let graph: Graph = graphOf([], []);

addEventListener('message', ({ data }: MessageEvent<Question>) => {
  if (data.songs) {
    pool = data.songs.pool;
    graph = graphOf(data.songs.links, pool.map((t) => t.id));
  }
  postMessage(findRoute(pool, graph, data.wish).map((t): TrackId => t.id));
});
