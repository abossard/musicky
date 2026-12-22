import { bpmText } from '../../../../core/bars';
import { strengthOf } from '../../../../core/energy';
import { energyOf } from '../../../../core/fit';
import type { Graph, Link } from '../../../../core/graph';
import { reasonsFor } from '../../../../core/reasons';
import type { Section, SetItem, Track, TrackId } from '../../../../core/types';
import type { PlacedSong, RiverMap } from './layout';

/** A song as the picture needs it. */
export interface RiverSong extends PlacedSong {
  title: string;
  key: string | null;
  tempo: string;
  cover?: string;
  /** They are the picture of a song without a cover. */
  sections: Section[];
  missing: boolean;
  /** The place on the route, from 1. Null: aside. */
  order: number | null;
  /** No way out: no link goes from this song to a song of the set. The last songs of the evening need none. */
  isDeadEnd: boolean;
}

/** One line from a song to a song: a link, a step of the route, or both. */
export interface RiverLine {
  from: TrackId;
  to: TrackId;
  /** Null: the route goes here, but there is no link yet. */
  rating: Link['rating'] | null;
  /** Why the match is weak, in short words, or null. */
  weak: string | null;
  /** The step of the route, from 0, or null. */
  step: number | null;
}

export interface Content {
  phases: string[];
  songs: RiverSong[];
  byId: Map<TrackId, RiverSong>;
  /** The best rating is first. */
  lines: RiverLine[];
  /** The number of links from the phases before this phase into this phase or a later one. */
  waysInto: number[];
  /** The energies of all songs, from low to high. */
  energies: number[];
  map: RiverMap;
}

export interface SetData {
  phases: string[];
  set: SetItem[];
  tracks: ReadonlyMap<TrackId, Track>;
  graph: Graph;
}

/** "Losing It" is enough on a cover. The version is in the list and in the deck. */
const shortTitle = (title: string) => title.replace(/\s*[([].*$/, '').trim() || title;

/** Songs with the same energy stand higher when they are stronger. This never changes the band. */
function fineEnergy(track: Track): number {
  const band = Math.round(energyOf(track));
  return band + Math.max(-0.45, Math.min(0.45, strengthOf(track) - band));
}

/**
 * The energy line of the wish goes from the calmest song of the set (1) to the strongest one (10).
 * These two functions say which energy in the river that is, and the other way.
 */
export function wishToEnergy({ energies }: Content, wish: number): number {
  if (energies.length < 2) return wish;
  const at = Math.max(0, Math.min(1, (wish - 1) / 9)) * (energies.length - 1);
  const left = Math.min(energies.length - 2, Math.floor(at));
  return energies[left] + (at - left) * (energies[left + 1] - energies[left]);
}
export function energyToWish({ energies }: Content, energy: number): number {
  if (energies.length < 2) return Math.max(1, Math.min(10, energy));
  const above = energies.findIndex((e) => e >= energy);
  if (above < 1) return above === 0 ? 1 : 10;
  const [a, b] = [energies[above - 1], energies[above]];
  return 1 + (9 * (above - 1 + (energy - a) / (b - a))) / (energies.length - 1);
}

const songOf = (track: Track, phase: string): RiverSong => ({
  id: track.id, phase, energy: fineEnergy(track), onRoute: false, order: null, isDeadEnd: false, missing: track.missing,
  title: shortTitle(track.title), key: track.key, tempo: bpmText(track).replace(/\..*/, ''), cover: track.cover, sections: track.sections,
});

/** Everything that the river shows of a set. A song that left the library is not in the picture. */
export function contentOf({ phases, set, tracks, graph }: SetData): Content {
  const items = set.filter((item) => tracks.has(item.id));
  const inSet = new Set(items.map((item) => item.id));
  const links = graph.links.filter((l) => inSet.has(l.from) && inSet.has(l.to)).sort((a, b) => b.rating - a.rating);
  const hasWay = new Set(links.map((l) => l.from));
  const route = items.filter((item) => !item.aside);
  const last = items.at(-1)?.phase;

  const songs = items.map(({ id, phase, aside }): RiverSong => ({
    ...songOf(tracks.get(id)!, phases.includes(phase) ? phase : phases[0]),
    onRoute: !aside,
    isDeadEnd: phase !== last && !hasWay.has(id),
  }));
  const byId = new Map(songs.map((s) => [s.id, s]));
  route.forEach((item, i) => (byId.get(item.id)!.order = i + 1));

  const weakness = (from: TrackId, to: TrackId, link?: Link) => reasonsFor(tracks.get(from)!, tracks.get(to)!, link).find((r) => r.grade === 'weak')?.text ?? null;
  const stepOf = (from: TrackId, to: TrackId) => {
    const order = byId.get(from)!.order;
    return order != null && byId.get(to)!.order === order + 1 ? order - 1 : null;
  };
  const lines: RiverLine[] = links.map((link) => ({ from: link.from, to: link.to, rating: link.rating, weak: weakness(link.from, link.to, link), step: stepOf(link.from, link.to) }));
  const linked = new Set(lines.map((l) => l.step));
  route.slice(1).forEach(({ id }, i) => {
    if (!linked.has(i)) lines.push({ from: route[i].id, to: id, rating: null, weak: weakness(route[i].id, id), step: i });
  });

  const phaseOf = (id: TrackId) => phases.indexOf(byId.get(id)!.phase);
  const waysInto = phases.map((_, i) => links.filter((l) => phaseOf(l.from) < i && phaseOf(l.to) >= i).length);
  return { phases, songs, byId, lines, waysInto, energies: songs.map((s) => s.energy).sort((a, b) => a - b), map: { phases, songs, links } };
}

/** A song that can come after the song in focus. It has one of the keys 1 to 9, in this order. */
export interface Way {
  song: RiverSong;
  /** Not in the set yet. */
  isNew: boolean;
  weak: string | null;
}

export function waysFrom(from: TrackId | null, ways: TrackId[], { byId, phases }: Content, { tracks, graph }: SetData): Way[] {
  const start = from == null ? undefined : tracks.get(from);
  if (!start) return [];
  return ways.flatMap((id) => {
    const track = tracks.get(id);
    if (!track) return [];
    const weak = reasonsFor(start, track, graph.link(start.id, id)).find((r) => r.grade === 'weak')?.text ?? null;
    return [{ song: byId.get(id) ?? songOf(track, byId.get(start.id)?.phase ?? phases[0]), isNew: !byId.has(id), weak }];
  });
}

/** Songs without a way out, in the order of the set. */
export const deadEndsOf = (data: SetData): TrackId[] => contentOf(data).songs.filter((s) => s.isDeadEnd).map((s) => s.id);
