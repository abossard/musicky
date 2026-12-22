import { count } from '../../../core/session';
import type { Track } from '../../../core/types';
import { player } from '../../player';
import { notify } from '../../notice';
import { act, getState, load } from '../../store';

export function play(track: Track) {
  load(track.id);
  player.play(track);
}

/** A press on a track: play it, or stop it when it plays. While the drops play, they go on from this track. */
export function press(track: Track) {
  const { playing, mode, id } = player.state();
  if (playing && id === track.id) player.stop();
  else if (playing && mode === 'drops') player.skipTo(track);
  else play(track);
}

export const playDrops = (tracks: Track[]) => player.playDrops(tracks, (track) => load(track.id));

/** Put the tracks into the set, and say it. */
export function addTracks(tracks: Track[]) {
  const inSet = new Set(getState().session.state.set.map((item) => item.id));
  const fresh = tracks.filter((track) => !inSet.has(track.id));
  act({ type: 'add', ids: fresh.map((track) => track.id) });
  if (!fresh.length) notify(tracks.length === 1 ? `${tracks[0].title} is in the set already.` : 'All these tracks are in the set already.');
  else notify(fresh.length === 1 ? `Added: ${fresh[0].title}` : `${count(fresh.length, 'track')} added to the set.`);
}
