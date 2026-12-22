import { strengthOf } from './energy';
import { byFit, energyOf, fit, type Fit } from './fit';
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

/** A song that can come after another one. */
export interface Way {
  track: Track;
  fit: Fit;
  link: Link | null;
  /** The person linked it, or it is in the set, or it is new. */
  of: 'link' | 'set' | 'library';
}

export interface WaysWish {
  graph: Graph;
  /** All songs of the set. */
  set: Track[];
  /** All songs that can come into the set. */
  library: Track[];
  /** Songs that do not come again, such as the route before this song. A linked song is always a way. */
  played: Track[];
  /** The energy of the next song against this one. A linked song is always a way. */
  energy: 'calmer' | 'same' | 'more';
}

/** The numbers of songs without a link: from the set, and new ones. */
const FROM_SET = 4;
const NEW = 8;
/** From this difference of the strength on, a song is calmer or has more energy. */
const STEP = 0.4;

/** The ways on from a song: the linked songs first, then songs of the set that fit, then new ones. */
export function waysOn(from: Track, { graph, set, library, played, energy }: WaysWish): Way[] {
  const inSet = new Set(set.map((t) => t.id));
  const linked = graph.out(from.id).map((l) => l.to);
  const byId = new Map([...library, ...set].map((t) => [t.id, t]));
  const names = new Set([from, ...played, ...linked.flatMap((id) => byId.get(id) ?? [])].map(songName));
  const isNew = ({ track }: { track: Track }) => {
    const name = songName(track);
    return !names.has(name) && names.add(name);
  };
  const side = { calmer: -1, same: 0, more: 1 }[energy];
  const strength = strengthOf(from);
  const fits = (track: Track) => !track.missing && (!side || (strengthOf(track) - strength) * side >= STEP);
  const best = (pool: Track[]) => byFit(from, pool.filter(fits), energyOf(from) + side);
  const ways = (found: { track: Track; fit: Fit }[], of: Way['of']): Way[] => found.map((way) => ({ ...way, link: null, of }));
  // A song of the set has its place already, so it is only a way when it fits well.
  const near = best(set).filter((s) => s.fit.good && isNew(s)).slice(0, FROM_SET);
  const setNames = new Set(set.map(songName));
  const fresh = best(library.filter((t) => !inSet.has(t.id))).filter((s) => !setNames.has(songName(s.track)) && isNew(s)).slice(0, NEW);
  return [
    ...graph.out(from.id).flatMap((link): Way[] => {
      const track = byId.get(link.to);
      return track ? [{ track, fit: fit(from, track, energyOf(track), link), link, of: 'link' }] : [];
    }),
    ...ways(near, 'set'),
    ...ways(fresh, 'library'),
  ];
}
