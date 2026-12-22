import type { TrackId } from '../../../../core/types';
import type { Point } from '../../../gestures';
import type { Content } from './content';
import { energyAt, type Layout, type Place } from './layout';

/** What a drag can move. */
export type Thing =
  | { is: 'song'; song: TrackId }
  /** The part of the route between two songs. The first step is 0. */
  | { is: 'route'; step: number }
  /** A point of the energy line of the wish. */
  | { is: 'wish'; point: number; line: number[] }
  /** A frame around songs, from this place. */
  | { is: 'frame' };

/** The place where a song lands: before the song with this place on the route, counted from 0 without the songs that move. */
export interface Landing {
  phase: string;
  to: number;
}

export type Hand =
  | { is: 'free' }
  /** `far`: the song left its place. `on`: the song under it, which gets the link. */
  | { is: 'song'; song: TrackId; at: Point; far: boolean; on: TrackId | null; landing: Landing | null }
  | { is: 'route'; step: number; at: Point; on: TrackId | null }
  | { is: 'wish'; point: number; line: number[] }
  | { is: 'frame'; start: Point; at: Point };

export type HandEvent =
  | { type: 'take'; thing: Thing; at: Point }
  /** `near`: the songs around the pointer with their distance to it in pixels, measured from the edge of the cover. The nearest one is first. */
  | { type: 'move'; at: Point; place: Place; near: { song: TrackId; distance: number }[]; landing: Landing | null }
  | { type: 'let go' };

export const FREE: Hand = { is: 'free' };
/** A cover pulls the pointer in from this distance, and it keeps it until it is this far away, in pixels. */
const MAGNET = { catch: 20, keep: 34, better: 10 };
const LEFT_PLACE = 6;

/** The song that holds the pointer. A near song takes it over only when it is clearly nearer. */
function magnet(on: TrackId | null, near: { song: TrackId; distance: number }[]): TrackId | null {
  const first = near[0];
  const held = near.find((n) => n.song === on);
  if (held && held.distance <= MAGNET.keep && held.distance - first.distance < MAGNET.better) return on;
  return first && first.distance <= MAGNET.catch ? first.song : null;
}

/** Pure. An event that does not fit the state changes nothing. */
export function nextHand(hand: Hand, event: HandEvent, bands: Layout['bands']): Hand {
  if (event.type === 'let go') return FREE;
  if (event.type === 'take') {
    if (hand.is !== 'free') return hand;
    const { thing, at } = event;
    switch (thing.is) {
      case 'song': return { is: 'song', song: thing.song, at, far: false, on: null, landing: null };
      case 'route': return { is: 'route', step: thing.step, at, on: null };
      case 'wish': return { is: 'wish', point: thing.point, line: thing.line };
      case 'frame': return { is: 'frame', start: at, at };
    }
  }
  const { at, place, near, landing } = event;
  switch (hand.is) {
    case 'free': return hand;
    case 'song': {
      const far = hand.far || Math.hypot(at.x - hand.at.x, at.y - hand.at.y) > LEFT_PLACE;
      if (!far) return hand;
      const on = magnet(hand.on, near.filter((n) => n.song !== hand.song));
      return { ...hand, at, far, on, landing: on ? null : landing };
    }
    case 'route': return { ...hand, at, on: magnet(hand.on, near) };
    case 'wish': return { ...hand, line: hand.line.map((energy, i) => (i === hand.point ? Math.round(Math.max(1, Math.min(10, energyAt(bands, place.e))) * 10) / 10 : energy)) };
    case 'frame': return { ...hand, at };
  }
}

/** The place in time under the pointer, as a phase and a place on the route. `moving` are the songs in the hand. */
export function landingAt({ songs }: Pick<Content, 'songs'>, { areas, places }: Layout, t: number, moving: ReadonlySet<TrackId>): Landing {
  const phase = areas.findIndex((a) => t < a.to);
  const at = phase < 0 ? areas.length - 1 : phase;
  const order = new Map(areas.map((a, i) => [a.phase, i]));
  const isBefore = (song: { id: TrackId; phase: string }) => order.get(song.phase)! < at || (order.get(song.phase) === at && places.get(song.id)!.t < t);
  return { phase: areas[at].phase, to: songs.filter((s) => s.onRoute && !moving.has(s.id) && isBefore(s)).length };
}
