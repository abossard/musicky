import { energyCurve, goalsAlong } from './draft';
import { energyOf, fit, type Fit } from './fit';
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

function stepTo(from: Track, track: Track, link: Link | undefined, wantedEnergy: number): Step & { cost: number } {
  const f = fit(from, track, wantedEnergy, link);
  const energy = Math.abs(energyOf(track) - wantedEnergy);
  return { track, fit: f, link: link ?? null, cost: link ? LINK_COST[link.rating] + energy * 0.5 : f.cost + 1 };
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

/** A good walk through the pool: it follows links, keeps key and tempo close, and follows the energy line. An empty list when there is no way. */
export function findRoute(pool: Track[], graph: Graph, { start, length, energy, onlyLinks = false }: RouteWish): Track[] {
  const usable = pool.filter((t) => !t.missing);
  const mean = usable.reduce((sum, t) => sum + t.duration, 0) / Math.max(1, usable.length);
  const count = Math.max(1, Math.min(new Set(usable.map(songName)).size, Math.round(length / mean)));
  const goals = energy ? goalsAlong(energy, count) : energyCurve(count);
  const begin = (t: Track): Walk => ({ tracks: [t], names: new Set([songName(t)]), length: t.duration, cost: start ? 0 : Math.abs(energyOf(t) - goals[0]) + (graph.out(t.id).length ? 0 : 1) });
  let walks = (start ? [start] : usable).map(begin).sort((a, b) => a.cost - b.cost).slice(0, WALKS);
  let best = walks[0];
  const open = (walk: Walk) => walk.length + mean / 2 < length;
  while (walks.some(open)) {
    const next = walks.filter(open).flatMap((walk) => {
      const from = walk.tracks[walk.tracks.length - 1];
      const goal = goals[Math.min(walk.tracks.length, count - 1)];
      return usable
        .filter((t) => !walk.names.has(songName(t)) && (!onlyLinks || graph.link(from.id, t.id)))
        .map((t) => stepTo(from, t, graph.link(from.id, t.id), goal))
        .sort((a, b) => a.cost - b.cost)
        .slice(0, WAYS)
        .map(({ track, cost }): Walk => ({ tracks: [...walk.tracks, track], names: new Set(walk.names).add(songName(track)), length: walk.length + track.duration, cost: walk.cost + cost }));
    });
    if (!next.length) break;
    walks = next.sort((a, b) => a.cost - b.cost).slice(0, WALKS);
    best = walks[0];
  }
  return best?.tracks ?? [];
}
