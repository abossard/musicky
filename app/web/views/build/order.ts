import { bpmText } from '../../../core/bars';
import { apply, routeOf } from '../../../core/session';
import type { Action, SessionState, Track, TrackId } from '../../../core/types';

export interface Row {
  id: TrackId;
  /** Undefined when the file left the library. */
  track: Track | undefined;
  /** Place in the set, from 0. */
  place: number;
}

/** One phase with its tracks, in play order. */
export interface Part {
  phase: string;
  rows: Row[];
  seconds: number;
}

/** The list shows the route. The songs that are aside are not in it. */
export const onRoute = (state: SessionState): SessionState => (state.set.some((s) => s.aside) ? { ...state, set: routeOf(state.set) } : state);

export function parts({ phases, set }: SessionState, byId: Map<TrackId, Track>): Part[] {
  const rows = set.map((item, place) => ({ id: item.id, track: byId.get(item.id), place }));
  return phases.map((phase, i) => {
    const own = rows.filter(({ place }) => set[place].phase === phase || (i === 0 && !phases.includes(set[place].phase)));
    return { phase, rows: own, seconds: totalSeconds(own) };
  });
}

const totalSeconds = (rows: Row[]) => rows.reduce((sum, r) => sum + (r.track?.duration ?? 0), 0);

export function minutes(seconds: number): string {
  const all = Math.round(seconds / 60);
  return all < 100 ? `${all} min` : `${Math.floor(all / 60)} h ${all % 60} min`;
}

/** A place between two tracks. `gap` counts all tracks before it. */
export interface Place {
  phase: string;
  gap: number;
}

/** The action, or null when it changes nothing. */
const ifNew = (state: SessionState, action: Action) => (apply(state, action) === state ? null : action);

export function moveTo(state: SessionState, ids: TrackId[], { phase, gap }: Place): Action | null {
  const to = state.set.slice(0, gap).filter((s) => !ids.includes(s.id)).length;
  return ifNew(state, { type: 'move', ids, to, phase });
}

/** Move the tracks one place up (-1) or down (1). At the edge of a phase they go into the next phase first. */
export function moveOne(state: SessionState, ids: TrackId[], step: -1 | 1): Action | null {
  const { set } = state;
  const chosen = set.filter((s) => ids.includes(s.id));
  if (!chosen.length) return null;
  const edge = step < 0 ? chosen[0] : chosen[chosen.length - 1];
  const at = set.indexOf(edge);
  const neighbour = set[at + step];
  if (neighbour?.phase === edge.phase) return moveTo(state, ids, { phase: edge.phase, gap: step < 0 ? at - 1 : at + 2 });
  return moveToPhase(state, ids, step);
}

/** Move the tracks to the phase before (-1) or after (1), to the place there that is nearest. */
export function moveToPhase(state: SessionState, ids: TrackId[], step: -1 | 1): Action | null {
  const { phases, set } = state;
  const now = set.filter((s) => ids.includes(s.id)).map((s) => phases.indexOf(s.phase));
  const phase = phases[(step < 0 ? Math.min(...now) : Math.max(...now)) + step];
  if (!phase) return null;
  return step < 0 ? moveToEnd(state, ids, phase) : moveTo(state, ids, { phase, gap: tracksUpTo(state, phase, false) });
}

export const moveToEnd = (state: SessionState, ids: TrackId[], phase: string) => moveTo(state, ids, { phase, gap: tracksUpTo(state, phase, true) });

const tracksUpTo = ({ phases, set }: SessionState, phase: string, included: boolean) =>
  set.filter((s) => phases.indexOf(s.phase) < phases.indexOf(phase) + (included ? 1 : 0)).length;

/** The set as text, for a message or a web page. */
export function trackList(name: string, { set }: SessionState, byId: Map<TrackId, Track>): string {
  const lines = set.map((s, i) => {
    const t = byId.get(s.id);
    if (!t) return `${i + 1}. (not in the library)`;
    return `${i + 1}. ${[t.artist, t.title].filter(Boolean).join(' - ')} (${[`${bpmText(t)} BPM`, t.key].filter(Boolean).join(', ')})`;
  });
  return [name, '', ...lines].join('\n');
}
