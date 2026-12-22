import { phaseAt } from '../../../core/draft';
import { tempoChange } from '../../../core/fit';
import { inScope } from '../../../core/session';
import type { SessionState, SetItem, Track, TrackId } from '../../../core/types';

/** The largest tempo change, in percent, from the usual tempo of the songs to a song of the draft. */
const TEMPO_RANGE = 6;
/** With fewer songs than this, all of them count. */
const ENOUGH = 60;

/** The songs for a first set: in the folders of the session, and near the usual tempo. A route that starts at a rare tempo soon finds no song that fits. */
export function draftPool(tracks: Track[], state: Pick<SessionState, 'scope'>): Track[] {
  const pool = tracks.filter((t) => !t.missing && inScope(t, state));
  const usual = pool.map((t) => t.grid.bpm).toSorted((a, b) => a - b)[pool.length >> 1];
  const near = pool.filter((t) => Math.abs(tempoChange(usual, t.grid.bpm)) <= TEMPO_RANGE);
  return near.length >= ENOUGH ? near : pool;
}

/** The phases get equal parts of a new set. */
export const draftSet = (route: TrackId[], phases: string[]): SetItem[] => route.map((id, i) => ({ id, phase: phaseAt(phases, i, route.length) }));
