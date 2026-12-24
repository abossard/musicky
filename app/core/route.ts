import { barLength } from './bars';
import { changeBetween, type Change } from './change';
import { energyPlaces, goalAt } from './energy';
import { fit, fitWithoutVoices } from './fit';
import type { Graph, Link } from './graph';
import { identityOf } from './songs';
import type { Track, TrackId } from './types';

/* A route is a walk through the songs of a set. This file finds one, and it knows when each song plays. */

/** One song on the timeline of a route. */
export interface Stop {
  track: Track;
  /** The first bar that plays, and the bar where the song is silent again. */
  from: number;
  to: number;
  /** Seconds from the start of the route. While two songs play, both have the tempo of the first one. */
  start: number;
  end: number;
  /** The change into the next song. Null at the end of the route. */
  change: Change | null;
}

/** A song plays alone for this number of bars between two changes. */
const ALONE = 8;

/** When each song of the route starts and ends. */
export function timesOf(route: Track[], graph: Graph): Stop[] {
  const stops: Stop[] = [];
  let [from, alone, time] = [0, 0, 0];
  let start = 0;
  route.forEach((track, i) => {
    const next = route[i + 1];
    const change = next ? changeBetween(track, next, graph.link(track.id, next.id), alone + (i && ALONE)) : null;
    const to = change ? change.out + change.bars : track.bars;
    const bar = barLength(track.grid);
    const end = time + Math.max(0, to - alone) * bar;
    stops.push({ track, from, to, start, end, change });
    if (!change) return;
    [from, alone, time, start] = [change.in, change.in + change.bars * change.fold, end, end - change.bars * bar];
  });
  return stops;
}

export const lengthOf = (stops: Stop[]) => stops.at(-1)?.end ?? 0;

export interface RouteWish {
  /** Seconds of music. */
  length: number;
  /** The energy line, on the places from the calmest song (1) to the strongest song (10) of the pool. */
  energy: number[];
  start?: TrackId;
  /** The phase of a song, from 0. The phases go forward on the route. Without it, all songs can be everywhere. */
  phaseOf?: ReadonlyMap<TrackId, number>;
  /** Use only links of the person. */
  onlyLinks?: boolean;
  /** The routes that the person saw already. The new one is different when there is another way, and it takes other songs first. */
  not?: TrackId[][];
}

/** A link of the person counts more than each calculated reason: they heard it. */
const LINK_COST: Record<Link['rating'], number> = { 1: 0.6, 2: 0.2, 3: 0 };
/** What a step costs. The unit is the unit of `Fit.cost`: a key clash costs 3. */
const COST = {
  /** A step that the person did not hear yet. */
  noLink: 2,
  /** For the distance from the energy line, times itself. One step away is nothing, five steps away is worse than a key clash. */
  energy: 0.22,
  /** For each phase that the route goes back. */
  back: 12,
  /** For a phase that comes too early or too late, for each tenth of the route. */
  phase: 0.7,
  /** The song leaves before the floor knows it. */
  short: 3,
  /** At the end: for the part of the wished length that is missing or too much. A route with some bad steps is better than half a route. */
  length: 80,
  /** For each time that the song was on a route that the person saw already. */
  seen: 1,
};
/** A song shorter than this is short, in seconds. */
const SHORT = 75;

/** How many unfinished walks the search keeps, how many of them can end with the same song, and how many ways it follows from each. */
const WALKS = 60;
const SAME_END = 4;
const WAYS = 8;
/** The search for a different route stops after this number of routes that the person knows. */
const TRIES = 10;
/** The quick look finds this number of candidates. The change and the voices of each one need the slow look. */
const LOOKS = 14;

interface Walk {
  before: Walk | null;
  /** Its number in the pool. */
  song: number;
  /** The bar and the second where the song plays alone. */
  bar: number;
  time: number;
  cost: number;
  steps: number;
}

/** What does not depend on the wish. It stays while the person drags the line, so the route follows at once. */
interface Prepared {
  pool: Track[];
  graph: Graph;
  songs: Track[];
  identities: string[];
  places: number[];
  /** The cost of the step from one song to each song, without the voices. */
  quick: Map<number, { cost: Float32Array; links: Map<number, Link> }>;
  exact: Map<number, number>;
}
let last: Prepared | null = null;

function prepare(pool: Track[], graph: Graph): Prepared {
  if (last?.pool === pool && last.graph === graph) return last;
  const songs = pool.filter((t) => !t.missing && t.bars > 0);
  const places = energyPlaces(songs);
  return (last = { pool, graph, songs, identities: songs.map(identityOf), places: songs.map((t) => places.get(t.id)!), quick: new Map(), exact: new Map() });
}

function quickSteps(from: number, { songs, graph, quick }: Prepared) {
  const known = quick.get(from);
  if (known) return known;
  const linked = new Map(graph.out(songs[from].id).map((link) => [link.to, link]));
  const links = new Map(songs.flatMap((t, i): [number, Link][] => (linked.has(t.id) ? [[i, linked.get(t.id)!]] : [])));
  const cost = Float32Array.from(songs, (t, i) => (links.has(i) ? LINK_COST[links.get(i)!.rating] : fitWithoutVoices(songs[from], t).cost + COST.noLink));
  const found = { cost, links };
  quick.set(from, found);
  return found;
}

/** The same with the voices. */
function exactCost(from: number, to: number, link: Link | undefined, { songs, exact }: Prepared): number {
  if (link) return LINK_COST[link.rating];
  const step = from * songs.length + to;
  const known = exact.get(step) ?? fit(songs[from], songs[to]).cost + COST.noLink;
  exact.set(step, known);
  return known;
}

const has = (walk: Walk, identity: string, identities: string[]) => {
  for (let w: Walk | null = walk; w; w = w.before) if (identities[w.song] === identity) return true;
  return false;
};

/**
 * A good walk through the pool for a length and an energy line. It follows the links, the phases go forward, and where there is no link
 * it takes the song that fits. An empty list when there is no song.
 */
export function findRoute(pool: Track[], graph: Graph, wish: RouteWish): Track[] {
  const { not = [] } = wish;
  const known = new Set(not.map(String));
  const seen = new Map<TrackId, number>();
  const count = (ids: TrackId[]) => ids.forEach((id) => seen.set(id, (seen.get(id) ?? 0) + 1));
  not.forEach(count);
  for (let tries = 1; ; tries++) {
    const route = search(pool, graph, wish, seen);
    const ids = route.map((t) => t.id);
    if (tries === TRIES || !known.has(String(ids))) return route;
    count(ids);
  }
}

/** `seen`: how many times each song was on a route that the person saw. */
function search(pool: Track[], graph: Graph, { length: wanted, energy, start, phaseOf, onlyLinks = false }: RouteWish, seen: ReadonlyMap<TrackId, number>): Track[] {
  const prepared = prepare(pool, graph);
  const { songs, identities, places } = prepared;
  // A few songs cannot play for an hour. With such a goal, one more song is worth almost nothing.
  const length = Math.min(wanted, songs.reduce((sum, t) => sum + t.bars * barLength(t.grid), 0));
  const phase = songs.map((t) => phaseOf?.get(t.id) ?? 0);
  // A phase gets the same part of the route as it has of the songs.
  const partOf = (count: (p: number) => boolean) => phase.filter(count).length / phase.length;
  const parts = new Map([...new Set(phase)].map((p) => [p, { from: partOf((other) => other < p), to: partOf((other) => other <= p) }]));
  const old = songs.map((t) => (seen.get(t.id) ?? 0) * COST.seen);
  const seconds = (song: number, bars: number) => bars * barLength(songs[song].grid);
  /** How far the song is from the line and from its phase at this time. */
  const away = (song: number, time: number, weight = 1) => {
    const part = time / length;
    const off = places[song] - goalAt(energy, part);
    const { from, to } = parts.get(phase[song])!;
    return off * off * COST.energy * weight + Math.max(0, from - part, part - to) * 10 * COST.phase + old[song];
  };

  function goOn(walk: Walk): Walk[] {
    const { song: from, time, bar } = walk;
    const { cost, links } = quickSteps(from, prepared);
    // The end of this song is not known yet, so the goal is at its usual end.
    const about = time + seconds(from, Math.max(0, songs[from].bars * 0.85 - bar));
    const best: { song: number; cost: number }[] = [];
    for (let song = 0; song < songs.length; song++) {
      if (onlyLinks && !links.has(song)) continue;
      const full = cost[song] + away(song, about, links.has(song) ? 0.7 : 1) + Math.max(0, phase[from] - phase[song]) * COST.back;
      if ((best.length === LOOKS && full >= best[LOOKS - 1].cost) || has(walk, identities[song], identities)) continue;
      let at = best.length;
      while (at > 0 && best[at - 1].cost > full) at--;
      best.splice(at, 0, { song, cost: full });
      if (best.length > LOOKS) best.pop();
    }
    return best
      .map(({ song, cost: full }): Walk => {
        const link = links.get(song);
        const change = changeBetween(songs[from], songs[song], link);
        const leaves = Math.max(bar, change.out);
        const alone = time + seconds(from, leaves + change.bars - bar);
        const short = seconds(from, leaves - bar) < SHORT ? COST.short : 0;
        return {
          before: walk,
          song,
          bar: change.in + change.bars * change.fold,
          time: alone,
          cost: walk.cost + full - cost[song] + exactCost(from, song, link, prepared) + short,
          steps: walk.steps + 1,
        };
      })
      .sort(byCost)
      .slice(0, WAYS);
  }

  const first = songs.flatMap((t, song): Walk[] => (start && t.id !== start ? [] : [{ before: null, song, bar: 0, time: 0, cost: start ? 0 : away(song, 0), steps: 1 }]));
  let walks = first.sort(byCost).slice(0, WALKS);
  let best: { walk: Walk; cost: number } | null = null;
  while (walks.length) {
    for (const walk of walks) {
      const end = walk.time + seconds(walk.song, Math.max(0, songs[walk.song].bars - walk.bar));
      const cost = walk.cost / walk.steps + (Math.abs(end - length) / length) * COST.length;
      if (!best || cost < best.cost) best = { walk, cost };
    }
    walks = varied(walks.filter((walk) => walk.time < length).flatMap(goOn).sort(byCost));
  }
  const route: Track[] = [];
  for (let walk = best?.walk ?? null; walk; walk = walk.before) route.unshift(songs[walk.song]);
  return route;
}

const byCost = (a: Walk, b: Walk) => a.cost - b.cost;

/** The best walks, but only some with the same last song. So the search does not stay in one part of the graph. */
function varied(walks: Walk[]): Walk[] {
  const ends = new Map<number, number>();
  const kept: Walk[] = [];
  for (const walk of walks) {
    const same = ends.get(walk.song) ?? 0;
    if (same === SAME_END) continue;
    ends.set(walk.song, same + 1);
    if (kept.push(walk) === WALKS) break;
  }
  return kept;
}
