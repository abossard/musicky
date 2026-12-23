import { barTime } from '../../core/bars';
import { checkedIn } from '../../core/edits';
import { routeOf } from '../../core/session';
import type { Track } from '../../core/types';
import { notify } from '../notice';
import { player } from '../player';
import { getState, load, lookAt } from '../store';
import { changeSection } from './edit';
import { editing } from './editing';
import { m } from '../words';

/* The person says yes to the sections of a song, one after the other. A song is checked when each section has a yes or a correction. */

/** The bars before a border that the person hears, to check it. */
const LEAD = 2;

function look(track: Track, section: number) {
  editing.open({ is: 'section', section, of: track.id });
  player.seek(track, Math.max(0, barTime(track.grid, track.sections[section].start - LEAD)));
}

const isOpen = (track: Track) => !track.missing && checkedIn(track) < track.sections.length;

/** The songs of the set with sections that nobody checked, in play order. */
export function openSongs({ session, byId }: Pick<ReturnType<typeof getState>, 'session' | 'byId'>): Track[] {
  const { set } = session.state;
  return [...routeOf(set), ...set.filter((item) => item.aside)].flatMap(({ id }) => byId.get(id) ?? []).filter(isOpen);
}

/** Goes to the first section of the set that nobody checked. False: all songs are checked. */
export function checkSet(): boolean {
  const [track] = openSongs(getState());
  if (!track) return false;
  lookAt(null);
  load(track.id);
  look(track, track.sections.findIndex((s) => !s.by));
  return true;
}

/** This section is right. The frame and the sound go to the next one, and in Build to the next song. So one key for each section checks a set. */
export function confirm(track: Track, section: number) {
  changeSection(track, { type: 'confirm', index: section });
  if (track.sections[section + 1]) return look(track, section + 1);
  const { byId, view } = getState();
  if (isOpen(byId.get(track.id)!)) return;
  const left = view === 'build' ? openSongs(getState()).length : 0;
  notify(left ? m.deck_confirmed_left({ title: track.title, count: left }) : m.deck_confirmed_track({ title: track.title }));
  if (left) checkSet();
}
