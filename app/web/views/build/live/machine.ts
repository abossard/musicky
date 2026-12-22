import { barTime } from '../../../../core/bars';
import { changeBetween } from '../../../../core/change';
import type { Graph } from '../../../../core/graph';
import type { Track, TrackId } from '../../../../core/types';
import type { LiveWay } from '../../../player/plan';

/** Musicky plays the route by itself, and the person can take any way out. The trail is the way that was played. */
export type Live =
  | { is: 'off' }
  /** The last song of the trail plays. `taken` is the song that the person wants now, before the route. `lost` songs do not load. */
  | { is: 'on'; trail: TrackId[]; taken: TrackId | null; lost: TrackId[] }
  /** The sound stopped, and the person can keep the trail as the route. */
  | { is: 'over'; trail: TrackId[] };

export type LiveEvent =
  | { type: 'start'; song: TrackId }
  | { type: 'take'; song: TrackId }
  /** From the sound: this song took over, or it does not load. */
  | { type: 'enters'; song: TrackId }
  | { type: 'lost'; song: TrackId }
  | { type: 'stop' }
  | { type: 'close' };

export const OFF: Live = { is: 'off' };

/** Pure. An event that does not fit gives back the same state. */
export function next(live: Live, event: LiveEvent): Live {
  if (event.type === 'start') return { is: 'on', trail: [event.song], taken: null, lost: [] };
  if (event.type === 'close') return live.is === 'over' ? OFF : live;
  if (live.is !== 'on') return live;
  const present = live.trail.at(-1);
  const taken = 'song' in event && live.taken === event.song ? null : live.taken;
  switch (event.type) {
    case 'take':
      return event.song === present || event.song === live.taken ? live : { ...live, taken: event.song, lost: live.lost.filter((id) => id !== event.song) };
    case 'enters':
      return event.song === present ? live : { ...live, trail: [...live.trail, event.song], taken };
    case 'lost':
      return { ...live, taken, lost: [...live.lost, event.song] };
    case 'stop':
      // One song is no way that somebody wants to keep.
      return live.trail.length > 1 ? { is: 'over', trail: live.trail } : OFF;
  }
}

/** The song that comes next: the one that the person took, else the next one on the route that did not play. Null: the route is at its end. */
export function nextSong(live: Live, route: TrackId[]): TrackId | null {
  if (live.is !== 'on') return null;
  if (live.taken) return live.taken;
  const last = live.trail.findLast((id) => route.includes(id));
  const open = (id: TrackId) => !live.trail.includes(id) && !live.lost.includes(id);
  return route.slice(last ? route.indexOf(last) + 1 : 0).find(open) ?? null;
}

/** Where the present song goes. `bar` is the next bar where it can go out. What the person took comes there, and the route waits for the best place. */
export function wayFrom(live: Live, track: Track, bar: number, { route, byId, graph }: { route: TrackId[]; byId: ReadonlyMap<TrackId, Track>; graph: Graph }): LiveWay | null {
  const id = nextSong(live, route);
  const into = byId.get(id ?? '');
  if (live.is !== 'on' || !into) return null;
  const link = graph.link(track.id, into.id);
  const change = live.taken ? changeBetween(track, into, { out: barTime(track.grid, bar), in: link?.in ?? null, bars: link?.bars }) : changeBetween(track, into, link, bar);
  return { into, change };
}
