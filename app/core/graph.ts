import { energyCurve, goalsAlong } from './draft';
import { ENERGY_COST, energyOf, fit, type Fit } from './fit';
import { songName } from './songs';
import type { Track, TrackId } from './types';

/**
 * Songs that the person linked: "`from` goes well into `to`". Links are knowledge about songs, so they stay for all sets.
 * A set is a walk through this graph.
 */
export interface Link {
  from: TrackId;
  to: TrackId;
  /** Where `from` starts to go out and where `to` starts, in seconds. Null: Musicky chooses. */
  out: number | null;
  in: number | null;
  /** Both songs play for this number of bars of `from`. Missing: Musicky chooses. */
  bars?: number;
  /** 1 works, 2 good, 3 magic. */
  rating: 1 | 2 | 3;
  note: string;
}

export type LinkId = string;
export const linkId = (from: TrackId, to: TrackId): LinkId => `${from}>${to}`;
export const newLink = (from: TrackId, to: TrackId): Link => ({ from, to, out: null, in: null, rating: 2, note: '' });

/** Fast answers about the links between the given tracks. */
export interface Graph {
  out(id: TrackId): Link[];
  into(id: TrackId): Link[];
  link(from: TrackId, to: TrackId): Link | undefined;
  links: Link[];
}

export function graphOf(links: Iterable<Link>, tracks: Iterable<TrackId>): Graph {
  const known = new Set(tracks);
  const list = [...links].filter((l) => known.has(l.from) && known.has(l.to));
  const out = Map.groupBy(list, (l) => l.from);
  const into = Map.groupBy(list, (l) => l.to);
  const best = (a: Link, b: Link) => b.rating - a.rating;
  for (const group of [...out.values(), ...into.values()]) group.sort(best);
  const byId = new Map(list.map((l) => [linkId(l.from, l.to), l]));
  return { links: list, out: (id) => out.get(id) ?? [], into: (id) => into.get(id) ?? [], link: (from, to) => byId.get(linkId(from, to)) };
}

/** Songs without a linked way out. The person can get stuck there. */
export const deadEnds = (graph: Graph, ids: TrackId[]) => ids.filter((id) => !graph.out(id).length);

/** One step from a track to the next one. */
export interface Step {
  track: Track;
  fit: Fit;
  link: Link | null;
}

/** A link of the person counts more than each calculated reason: they heard it. */
const LINK_COST = { 1: 0.6, 2: 0.2, 3: 0 } as const;
const LINK_ENERGY_COST = 0.5;

function stepTo(from: Track, track: Track, link: Link | undefined, wantedEnergy: number): Step & { cost: number } {
  const f = fit(from, track, wantedEnergy, link);
  const energy = Math.abs(energyOf(track) - wantedEnergy);
  return { track, fit: f, link: link ?? null, cost: link ? LINK_COST[link.rating] + energy * LINK_ENERGY_COST : f.cost + 1 };
}

/** The ways on from a track: the linked songs first, then the best other songs of the pool. A song that was played does not come again. */
export function waysOn(from: Track, pool: Track[], graph: Graph, played: Track[], wantedEnergy: number, count: number): Step[] {
  const names = new Set([from, ...played].map(songName));
  const steps = pool.filter((t) => !t.missing && !names.has(songName(t))).map((t) => stepTo(from, t, graph.link(from.id, t.id), wantedEnergy));
  const linked = steps.filter((s) => s.link).sort((a, b) => a.cost - b.cost);
  const others = steps.filter((s) => !s.link).sort((a, b) => a.cost - b.cost);
  const seen = new Set(linked.map((s) => songName(s.track)));
  const more = others.filter((s) => !seen.has(songName(s.track)) && seen.add(songName(s.track)));
  return [...linked, ...more.slice(0, Math.max(0, count - linked.length))].map(({ track, fit: f, link }) => ({ track, fit: f, link }));
}

export interface RouteWish {
  start?: Track;
  /** Seconds of music, before the overlaps. */
  length: number;
  /** The energy line of the person. Without it: a slow rise, a peak, and a soft landing. */
  energy?: number[];
  /** Use only links of the person. */
  onlyLinks?: boolean;
}

interface Walk {
  tracks: Track[];
  names: Set<string>;
  length: number;
  cost: number;
}

/** How many unfinished walks the search keeps, and how many ways it follows from each. */
const WALKS = 80;
const WAYS = 8;

/** The steps from one track to each track of the pool: the cost without the energy, and if there is a link. */
interface Steps {
  cost: Float32Array;
  isLinked: Uint8Array;
}

/** What does not depend on the energy line. It stays while the person drags the line, so the route follows at once. */
interface Prepared {
  pool: Track[];
  graph: Graph;
  usable: Track[];
  names: string[];
  steps: Map<Track, Steps>;
}
const MOST_STEPS = 1000;
let last: Prepared | null = null;

function prepare(pool: Track[], graph: Graph): Prepared {
  if (last?.pool === pool && last.graph === graph && last.steps.size < MOST_STEPS) return last;
  const usable = pool.filter((t) => !t.missing);
  return (last = { pool, graph, usable, names: usable.map(songName), steps: new Map() });
}

function stepsFrom(from: Track, { usable, graph, steps }: Prepared): Steps {
  const known = steps.get(from);
  if (known) return known;
  const linked = new Map(graph.out(from.id).map((link) => [link.to, link]));
  const cost = Float32Array.from(usable, (t) => stepTo(from, t, linked.get(t.id), energyOf(t)).cost);
  const found = { cost, isLinked: Uint8Array.from(usable, (t) => (linked.has(t.id) ? 1 : 0)) };
  steps.set(from, found);
  return found;
}

/** The walks that are one track longer, only the best ones. */
function goOn(walk: Walk, goal: number, onlyLinks: boolean, prepared: Prepared): Walk[] {
  const { usable, names } = prepared;
  const { cost, isLinked } = stepsFrom(walk.tracks[walk.tracks.length - 1], prepared);
  const best: { i: number; cost: number }[] = [];
  for (let i = 0; i < usable.length; i++) {
    if (onlyLinks && !isLinked[i]) continue;
    const full = cost[i] + Math.abs(energyOf(usable[i]) - goal) * (isLinked[i] ? LINK_ENERGY_COST : ENERGY_COST);
    if ((best.length === WAYS && full >= best[WAYS - 1].cost) || walk.names.has(names[i])) continue;
    const at = best.findIndex((other) => full < other.cost);
    best.splice(at < 0 ? best.length : at, 0, { i, cost: full });
    if (best.length > WAYS) best.pop();
  }
  return best.map((step) => ({
    tracks: [...walk.tracks, usable[step.i]],
    names: new Set(walk.names).add(names[step.i]),
    length: walk.length + usable[step.i].duration,
    cost: walk.cost + step.cost,
  }));
}

/** A good walk through the pool: it follows links, keeps key and tempo close, and follows the energy line. An empty list when there is no way. */
export function findRoute(pool: Track[], graph: Graph, { start, length, energy, onlyLinks = false }: RouteWish): Track[] {
  const prepared = prepare(pool, graph);
  const { usable, names } = prepared;
  const mean = usable.reduce((sum, t) => sum + t.duration, 0) / Math.max(1, usable.length);
  const count = Math.max(1, Math.min(new Set(names).size, Math.round(length / mean)));
  const goals = energy ? goalsAlong(energy, count) : energyCurve(count);
  const begin = (t: Track, name: string): Walk => ({ tracks: [t], names: new Set([name]), length: t.duration, cost: start ? 0 : Math.abs(energyOf(t) - goals[0]) + (graph.out(t.id).length ? 0 : 1) });
  const byCost = (a: Walk, b: Walk) => a.cost - b.cost;
  let walks = (start ? [begin(start, songName(start))] : usable.map((t, i) => begin(t, names[i]))).sort(byCost).slice(0, WALKS);
  let best = walks[0];
  const open = (walk: Walk) => walk.length + mean / 2 < length;
  while (walks.some(open)) {
    const next = walks.filter(open).flatMap((walk) => goOn(walk, goals[Math.min(walk.tracks.length, count - 1)], onlyLinks, prepared));
    if (!next.length) break;
    walks = next.sort(byCost).slice(0, WALKS);
    best = walks[0];
  }
  return best?.tracks ?? [];
}
