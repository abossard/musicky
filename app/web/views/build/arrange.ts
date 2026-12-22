import { energyCurve, phaseAt } from '../../../core/draft';
import { energyOf, fit } from '../../../core/fit';
import { songName } from '../../../core/songs';
import type { SessionState, SetItem, Track, TrackId } from '../../../core/types';

/* Against the cost of a change in `fit`: a change that needs a check, two versions of one song in a row, one step of energy away from the goal. */
const BAD_CHANGE = 3;
const SAME_SONG = 12;
const ENERGY_STEP = 2;

/** This many tracks can move together. */
const TOGETHER = 3;
/** A longer set gets only the first, quick order. */
const LONGEST = 120;

/**
 * The same tracks in a good order: small changes from track to track, and the energy rises to a peak and lands softly.
 * It starts with the best next track each time. Then it moves one to three tracks as long as the order gets better.
 */
function arrange(tracks: Track[], phases: string[]): Track[] {
  const count = tracks.length;
  const goals = energyCurve(count, phases);
  const names = tracks.map(songName);
  const away = tracks.map((track) => goals.map((goal) => Math.abs(energyOf(track) - goal) * ENERGY_STEP));
  const change = tracks.map((from, i) =>
    tracks.map((to, j) => {
      const { cost, good } = fit(from, to);
      return cost + (good ? 0 : BAD_CHANGE) + (names[i] === names[j] ? SAME_SONG : 0);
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
export function inGoodOrder({ set, phases }: SessionState, byId: Map<TrackId, Track>): SetItem[] {
  const known = arrange(tracksOf(set, byId), phases).map((track) => track.id);
  const lost = set.filter(({ id }) => !byId.has(id)).map(({ id }) => id);
  return [...known, ...lost].map((id, i) => ({ id, phase: phaseAt(phases, i, set.length) }));
}
