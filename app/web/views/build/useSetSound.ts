import { useEffect, useRef } from 'react';
import type { Track, TrackId } from '../../../core/types';
import { player, usePlaying } from '../../player';
import { playOrStop } from '../../playOrStop';
import { load, useStore } from '../../store';
import { isLive } from './live/live';
import { hear as hearPair } from './pairs';

/** The cursor rests this long on a track before the deck and the sound follow, in milliseconds. */
const REST = 110;

/** The sound while the person works on the set. The deck always shows the track that sounds. In the live mode, only the live bar and the ways out change the sound. */
export function useSetSound(byId: Map<TrackId, Track>) {
  const playing = usePlaying();
  const changeInto = useStore((s) => s.change?.to ?? null);
  const rest = useRef(0);
  useEffect(() => () => clearTimeout(rest.current), []);

  const heard = playing.playing && playing.mode === 'transition' ? changeInto : null;

  const play = (id: TrackId) => {
    const track = byId.get(id);
    if (!track) return;
    load(id);
    player.play(track);
  };
  const toggle = (id: TrackId) => {
    const track = byId.get(id);
    if (track && !isLive()) playOrStop(track);
  };

  /** Hear how `from` goes into the track, or stop it. Without `from`, hear the track. */
  const hear = (id: TrackId, from: TrackId | undefined) => {
    if (heard === id) player.stop();
    else if (!from) toggle(id);
    else hearPair({ from, to: id }, id);
  };

  /** The cursor is on this track now, so the track goes into the deck. While a track sounds, `next` starts the sound of this one. */
  const follow = (id: TrackId, next?: (id: TrackId) => void) => {
    const before = player.state();
    const sounds = heard ?? before.id;
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      // The person was faster and plays something different already.
      const now = player.state();
      if (now.mode !== before.mode || now.id !== before.id) return;
      if (!player.state().playing || isLive()) load(id);
      else if (id !== sounds) next?.(id);
    }, REST);
  };

  return {
    /** The track that plays alone. */
    played: playing.playing && playing.mode === 'track' ? playing.id : null,
    /** The person hears the change into this track. */
    heard,
    play,
    playOrStop: toggle,
    hear,
    follow,
  };
}
