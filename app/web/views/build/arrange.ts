import { phaseAt } from '../../../core/draft';
import { energyPlaces, goalAt } from '../../../core/energy';
import { fit } from '../../../core/fit';
import type { Graph } from '../../../core/graph';
import { identityOf } from '../../../core/songs';
import type { SessionState, SetItem, Track, TrackId } from '../../../core/types';

/* Against the cost of a change in `fit`: a change that needs a check, two copies of one track in a row, one place away from the energy line. A link of the person costs nothing. */
const BAD_CHANGE = 3;
const COPY = 12;
const ENERGY_STEP = 0.9;

/** This many tracks can move together. */
const TOGETHER = 3;
/** A longer set gets only the first, quick order. */
const LONGEST = 120;

/**
 * The same tracks in a good order: links and small changes from track to track, and the energy follows the line of the wish.
 * It starts with the best next track each time. Then it moves one to three tracks as long as the order gets better.
 */
function arrange(tracks: Track[], energy: number[], graph: Graph): Track[] {
  const count = tracks.length;
  const places = energyPlaces(tracks);
  const identities = tracks.map(identityOf);
  const away = tracks.map((track) => tracks.map((_, i) => Math.abs(places.get(track.id)! - goalAt(energy, (i + 0.5) / count)) * ENERGY_STEP));
  const change = tracks.map((from, i) =>
    tracks.map((to, j) => {
      if (graph.link(from.id, to.id)) return 0;
      const { cost, good } = fit(from, to);
      return cost + (good ? 0 : BAD_CHANGE) + (identities[i] === identities[j] ? COPY : 0);
    }),
  );
  const costAt = (track: number, place: number, before?: number) => away[track][place] + (before === undefined ? 0 : change[before][track]);

  const order: number[] = [];
  const open = new Set(tracks.keys());
  while (open.size) {
    const cost = (track: number) => costAt(track, order.length, order.at(-1));
    const next = [...open].reduce((best, track) => (cost(track) < cost(best) ? track : best));
    order.push(next);
    open.delete(next);
  }
  if (count > LONGEST) return order.map((i) => tracks[i]);

  /** The cost of the order when `size` tracks move from the place `from` to the place `to`. */
  const costOf = (from: number, size: number, to: number) => {
    let sum = 0;
    let before: number | undefined;
    for (let place = 0; place < count; place++) {
      const rest = place < to ? place : place - size;
      const track = order[place >= to && place < to + size ? from + place - to : rest < from ? rest : rest + size];
      sum += costAt(track, place, before);
      before = track;
    }
    return sum;
  };
  let lowest = costOf(0, 0, 0);
  for (let isBetter = true; isBetter; ) {
    isBetter = false;
    for (let size = 1; size <= TOGETHER; size++) {
      for (let from = 0; from + size <= count; from++) {
        for (let to = 0; to + size <= count; to++) {
          const cost = costOf(from, size, to);
          if (cost > lowest - 0.001) continue;
          order.splice(to, 0, ...order.splice(from, size));
          [lowest, isBetter] = [cost, true];
        }
      }
    }
  }
  return order.map((i) => tracks[i]);
}

const tracksOf = (set: SetItem[], byId: Map<TrackId, Track>) => set.flatMap(({ id }) => byId.get(id) ?? []);

/** The number of changes in the set that have a key clash or a large step in tempo. */
export function changesToCheck(set: SetItem[], byId: Map<TrackId, Track>): number {
  const tracks = tracksOf(set, byId);
  return tracks.slice(1).filter((track, i) => !fit(tracks[i], track).good).length;
}

/** The set in a good order, in equal parts for the phases. A track that left the library goes to the end. */
export function inGoodOrder({ set, phases, wish }: SessionState, byId: Map<TrackId, Track>, graph: Graph): SetItem[] {
  const known = arrange(tracksOf(set, byId), wish.energy, graph).map((track) => track.id);
  const lost = set.filter(({ id }) => !byId.has(id)).map(({ id }) => id);
  return [...known, ...lost].map((id, i) => ({ id, phase: phaseAt(phases, i, set.length) }));
}
