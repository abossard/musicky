import type { Track } from '../core/types';
import { player } from './player';
import { load } from './store';

/** A click on a track in a list: it goes into the deck and plays its drop. A second click stops it. */
export function playOrStop(track: Track) {
  const { playing, mode, id } = player.state();
  if (playing && mode === 'track' && id === track.id) return player.stop();
  load(track.id);
  player.play(track);
}
