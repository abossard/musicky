import type { TrackId } from '../../../../core/types';

/*
 * The place of each song in the river. Pure: the same set gives the same picture, and a small change moves little.
 * Time decides `t`: the phases follow each other, and in a phase each link and the route go on in time.
 * Energy decides `e`: each step of energy is a band, as high as its fullest place needs. So no cover is on another one.
 */

export interface PlacedSong {
  id: TrackId;
  phase: string;
  /** The whole number is the band. The rest is the height in the band. */
  energy: number;
  onRoute: boolean;
}

/** The songs in the order of the set, and the links with the most important one first. */
export interface RiverMap {
  phases: string[];
  songs: PlacedSong[];
  links: { from: TrackId; to: TrackId }[];
}

/** The free pixels on the screen in the direction of time and of energy. On a phone, the river is upright and can be longer than the screen. */
export interface Room {
  time: number;
  energy: number;
  upright: boolean;
}

/** In pixels at zoom 1, from the start of the evening and from the lowest energy. */
export interface Place {
  t: number;
  e: number;
}

export interface Area {
  phase: string;
  from: number;
  to: number;
  songs: number;
}

export interface Band {
  energy: number;
  from: number;
  to: number;
}

export interface Layout {
  places: Map<TrackId, Place>;
  areas: Area[];
  bands: Band[];
  length: number;
  height: number;
}

/** The space of one song, with its words and the gap to the next song. */
export const CELL = { wide: { time: 96, energy: 88 }, upright: { time: 84, energy: 56 } } as const;
type Cell = { time: number; energy: number };
/** A small set does not get larger covers than this. */
export const MOST_ZOOM = 1.25;
/** The least distance in time, in cells: from a song to the next one, along a link, and along the route, so that the route is easy to follow. */
const STEP = { next: 0.1, link: 0.25, route: 0.6 };
/** Free space before the first song and after the last song of a phase, in cells. On a phone, the name of the phase is above its first song. */
const EDGE = { wide: { start: 0.6, end: 0.6 }, upright: { start: 0.95, end: 0.72 } };
/** The bands that are always there, so that the height has a meaning in a small set too. */
const BANDS = { low: 5, high: 8 };
const EMPTY_BAND = 0.45;
/** The middle of a cover keeps this distance from the border of its band, in cells. */
const BORDER = 0.32;

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export function layoutRiver(map: RiverMap, room: Room): Layout {
  const cell = room.upright ? CELL.upright : CELL.wide;
  const rows = map.phases.map((phase) => inTime(map.songs.filter((s) => s.phase === phase), map.links));
  const levels = map.songs.map((s) => Math.round(s.energy));
  const low = Math.min(BANDS.low, ...levels);
  const high = Math.max(BANDS.high, ...levels);

  const into = Map.groupBy(map.links, (l) => l.to);
  /** The river when each band has space for this number of songs at the same time. */
  const riverWith = (layers: number[]) => {
    const flat = along(map.phases, rows, into, layers, low, cell, room.upright);
    return { layers, ...flat, ...stackSongs(map.songs, flat.times, low, high, cell) };
  };
  type River = ReturnType<typeof riverWith>;
  const zoomOf = ({ length, height }: River) => Math.min(room.time / length, room.energy / height, MOST_ZOOM);
  /** On a wide screen, the full river has the largest covers. On a phone, the river has the width of the screen, and it is as short as possible. */
  const isBetter = (a: River, b: River) => (room.upright ? a.height <= room.energy && a.length < b.length : zoomOf(a) > zoomOf(b));

  // More layers make the river shorter and higher. Each step helps the band that makes it so long.
  let river = riverWith(Array.from({ length: high - low + 1 }, () => 1));
  let best = river;
  while (room.upright ? river.height < room.energy : room.time / river.length < room.energy / river.height) {
    const next = river.layers.map((n, i) => riverWith(river.layers.with(i, n + 1))).reduce((a, b) => (b.length < a.length - 1e-6 || (b.length < a.length + 1e-6 && b.height < a.height) ? b : a));
    if (next.length > river.length - 1e-6) break;
    river = next;
    if (isBetter(river, best)) best = river;
  }

  const zoom = room.upright ? 1 : zoomOf(best);
  const [length, height] = [Math.max(best.length, room.time / zoom), Math.max(best.height, room.energy / zoom)];
  const [longer, higher] = [length / best.length, height / best.height];
  const bands = best.bands.map(({ energy, from, to }): Band => ({ energy, from: from * higher, to: to * higher }));
  const areas = best.areas.map((area): Area => ({ ...area, from: area.from * longer, to: area.to * longer }));
  const places = new Map([...best.places].map(([id, { t, e }]) => [id, { t: t * longer, e: e * higher }]));
  settle(map, places, bands, cell);
  return { places, areas, bands, length, height };
}

/**
 * The songs of one phase in the order of time. The route keeps its order, and each link goes on in time.
 * The set gives the order of all other songs: only a song that must be earlier moves, to the place before the song that it goes into.
 */
export function inTime(songs: PlacedSong[], links: RiverMap['links']): PlacedSong[] {
  const byId = new Map(songs.map((s) => [s.id, s]));
  const before = new Map<TrackId, TrackId[]>(songs.map((s) => [s.id, []]));
  const isBefore = (id: TrackId, later: TrackId, seen = new Set<TrackId>()): boolean =>
    before.get(later)!.some((x) => x === id || (!seen.has(x) && !!seen.add(x) && isBefore(id, x, seen)));
  const route = songs.filter((s) => s.onRoute);
  // A link that would make a circle goes back in time. The picture gives it an arrow.
  for (const { from, to } of [...route.slice(1).map((s, i) => ({ from: route[i].id, to: s.id })), ...links]) {
    if (from !== to && byId.has(from) && byId.has(to) && !isBefore(to, from)) before.get(to)!.push(from);
  }
  const order = new Set<PlacedSong>();
  const put = (song: PlacedSong) => {
    if (order.has(song)) return;
    before.get(song.id)!.forEach((id) => put(byId.get(id)!));
    order.add(song);
  };
  songs.forEach(put);
  return [...order];
}

/** Phases and songs in the direction of time, as short as possible. `layers` is the number of songs of each band that can be at the same time. */
function along(phases: string[], rows: PlacedSong[][], into: Map<TrackId, { from: TrackId }[]>, layers: number[], low: number, cell: Cell, upright: boolean) {
  const edge = upright ? EDGE.upright : EDGE.wide;
  const times = new Map<TrackId, number>();
  let from = 0;
  const areas = phases.map((phase, i): Area => {
    const inBand = layers.map((): number[] => []);
    const start = from + edge.start * cell.time;
    let last = start;
    let route = -Infinity;
    rows[i].forEach((song, n) => {
      const band = inBand[Math.round(song.energy) - low];
      let t = Math.max(last + (n ? STEP.next * cell.time : 0), (band.at(-layers[Math.round(song.energy) - low]) ?? -Infinity) + cell.time);
      if (song.onRoute) t = route = Math.max(t, route + STEP.route * cell.time);
      for (const link of into.get(song.id) ?? []) {
        const before = times.get(link.from);
        if (before != null && before >= start) t = Math.max(t, before + STEP.link * cell.time);
      }
      if (song.onRoute) route = t;
      times.set(song.id, (last = t));
      band.push(t);
    });
    const area = { phase, from, to: last + edge.end * cell.time, songs: rows[i].length };
    from = area.to;
    return area;
  });
  return { areas, times, length: from };
}

const areBeside = (a: Place, b: Place, cell: Cell) => Math.abs(a.t - b.t) < cell.time - 1e-6;

/**
 * The songs lie on each other like stones, from the lowest band to the highest one. Only songs that play at about the same time need more height.
 * In a band, the songs share as few layers as possible, and a song with a bit more energy goes to a higher layer.
 */
function stackSongs(songs: PlacedSong[], times: Map<TrackId, number>, low: number, high: number, cell: Cell) {
  const places = new Map<TrackId, Place>();
  const done: Place[] = [];
  const bands: Band[] = [];
  let from = 0;
  for (let energy = low; energy <= high; energy++) {
    const inBand = songs.filter((s) => Math.round(s.energy) === energy).sort((a, b) => times.get(a.id)! - times.get(b.id)!);
    const floor = energy === low ? cell.energy / 2 : from + BORDER * cell.energy;
    let top = from + EMPTY_BAND * cell.energy;
    for (const layer of layersOf(inBand, times, cell)) {
      const placed = layer.map((song) => {
        const place = { t: times.get(song.id)!, e: floor };
        for (const p of done) if (areBeside(p, place, cell)) place.e = Math.max(place.e, p.e + cell.energy);
        places.set(song.id, place);
        top = Math.max(top, place.e + BORDER * cell.energy);
        return place;
      });
      done.push(...placed);
    }
    bands.push({ energy, from, to: top });
    from = top;
  }
  const height = Math.max(from, ...done.map((p) => p.e + cell.energy / 2));
  bands[bands.length - 1].to = height;
  return { places, bands, height };
}

/** The songs of one band, in layers without songs beside each other. The number of layers is the largest number of songs at about the same time. */
function layersOf(inBand: PlacedSong[], times: Map<TrackId, number>, cell: Cell): PlacedSong[][] {
  let first = 0;
  let most = 0;
  inBand.forEach((song, i) => {
    while (times.get(inBand[first].id)! <= times.get(song.id)! - cell.time) first++;
    most = Math.max(most, i - first + 1);
  });
  const layers = Array.from({ length: most }, (): PlacedSong[] => []);
  for (const song of inBand) {
    const wanted = (song.energy - Math.round(song.energy) + 0.5) * most - 0.5;
    const isFree = (layer: PlacedSong[]) => !layer.length || times.get(layer[layer.length - 1].id)! <= times.get(song.id)! - cell.time;
    const free = layers.map((layer, i) => ({ layer, far: Math.abs(i - wanted) })).filter(({ layer }) => isFree(layer));
    free.reduce((best, l) => (l.far < best.far ? l : best)).layer.push(song);
  }
  return layers;
}

const SWEEPS = 14;

/** Each song moves to its energy and to the songs before and after it, as far as the songs above and below it let it. It changes `places`. */
function settle({ songs, links }: RiverMap, places: Map<TrackId, Place>, bands: Band[], cell: Cell) {
  const all = [...places.values()];
  const pulls = new Map<Place, { to: Place; force: number }[]>(all.map((p) => [p, []]));
  const pull = (from: TrackId, to: TrackId, force: number) => {
    const [a, b] = [places.get(from)!, places.get(to)!];
    pulls.get(a)!.push({ to: b, force });
    pulls.get(b)!.push({ to: a, force });
  };
  const route = songs.filter((s) => s.onRoute);
  route.slice(1).forEach((s, i) => pull(route[i].id, s.id, 3));
  links.forEach((l) => pull(l.from, l.to, 1));
  const height = bands[bands.length - 1].to;
  const stones = songs.toSorted((a, b) => places.get(a.id)!.t - places.get(b.id)!.t).map((song) => {
    const place = places.get(song.id)!;
    const band = bands[Math.round(song.energy) - bands[0].energy];
    const beside = all.filter((p) => p !== place && areBeside(p, place, cell));
    const border = Math.min(BORDER * cell.energy, (band.to - band.from) / 2);
    return {
      place, home: heightOf(bands, song.energy), pulls: pulls.get(place)!,
      below: beside.filter((p) => p.e < place.e), above: beside.filter((p) => p.e > place.e),
      low: Math.max(band.from + border, cell.energy / 2), high: Math.min(band.to - border, height - cell.energy / 2),
    };
  });
  for (let sweep = 0; sweep < SWEEPS; sweep++) {
    for (const { place, home, pulls, below, above, low, high } of stones) {
      let [sum, force] = [home * 3, 3];
      for (const p of pulls) [sum, force] = [sum + p.to.e * p.force, force + p.force];
      const least = below.reduce((most, p) => Math.max(most, p.e + cell.energy), low);
      const most = above.reduce((least, p) => Math.min(least, p.e - cell.energy), high);
      if (least <= most) place.e = clamp(sum / force, least, most);
    }
  }
}

/** From an energy such as 7.3 to a height in the river. */
export function heightOf(bands: Band[], energy: number): number {
  const band = bands[clamp(Math.round(energy) - bands[0].energy, 0, bands.length - 1)];
  return clamp(band.from + (energy - band.energy + 0.5) * (band.to - band.from), bands[0].from, bands[bands.length - 1].to);
}

/** From a height in the river to an energy. */
export function energyAt(bands: Band[], height: number): number {
  const band = bands.find((b) => height <= b.to) ?? bands[bands.length - 1];
  return clamp(band.energy - 0.5 + (height - band.from) / (band.to - band.from), bands[0].energy - 0.5, bands[bands.length - 1].energy + 0.5);
}

/**
 * The time in the river at a part of the route, from 0 to 1. Each song of the route is an equal part, as in the wish.
 * `times` are the places of these songs. Without a route, the parts go along the full river.
 */
export function timeOnRoute(times: number[], length: number, part: number): number {
  if (times.length < 2) return part * length;
  const at = part * times.length - 0.5;
  const i = clamp(Math.floor(at), 0, times.length - 2);
  return clamp(times[i] + (at - i) * (times[i + 1] - times[i]), 0, length);
}

/**
 * Free places for new songs after the song at `after`, at the height of their energy. They do not cover each other or a song in `keep`.
 * The new songs are not in the river yet, so nothing moves.
 */
export function placeNew({ bands, height }: Layout, upright: boolean, after: Place, energies: number[], keep: Place[]): Place[] {
  const cell = upright ? CELL.upright : CELL.wide;
  const taken = [...keep];
  return energies.map((energy) => {
    const home = heightOf(bands, energy);
    let best: (Place & { cost: number }) | null = null;
    for (const step of [1.3, 2.35]) {
      for (let k = -12; k <= 12; k++) {
        const place = { t: after.t + step * cell.time, e: home + (k * cell.energy) / 4 };
        if (k && (place.e < 0 || place.e > height)) continue;
        const covered = taken.filter((p) => Math.abs(p.t - place.t) < cell.time * 0.95 && Math.abs(p.e - place.e) < cell.energy * 0.95).length;
        const cost = covered * 20 + Math.abs(k) + step * 3;
        if (!best || cost < best.cost) best = { ...place, cost };
      }
    }
    taken.push(best!);
    return { t: best!.t, e: best!.e };
  });
}
