import { useEffect, useRef, useState } from 'react';
import type { Track, TrackId } from '../../../core/types';
import { player, usePlaying } from '../../player';
import { playOrStop } from '../../playOrStop';
import { load } from '../../store';

/** The cursor rests this long on a track before the deck and the sound follow, in milliseconds. */
const REST = 110;

/** The sound while the person works on the set. The deck always shows the track that sounds. */
export function useSetSound(byId: Map<TrackId, Track>) {
  const playing = usePlaying();
  const [changeInto, setChangeInto] = useState<TrackId | null>(null);
  const rest = useRef(0);
  useEffect(() => () => clearTimeout(rest.current), []);

  const heard = playing.playing && playing.mode === 'transition' ? changeInto : null;
  // First the track before the change, then the one after it.
  const inDeck = heard && playing.id;
  useEffect(() => {
    if (inDeck) load(inDeck);
  }, [inDeck]);

  const play = (id: TrackId) => {
    const track = byId.get(id);
    if (!track) return;
    load(id);
    player.play(track);
  };
  const toggle = (id: TrackId) => {
    const track = byId.get(id);
    if (track) playOrStop(track);
  };

  /** Hear how `from` goes into the track, or stop it. Without `from`, hear the track. */
  const hear = (id: TrackId, from: TrackId | undefined) => {
    const [before, track] = [byId.get(from ?? ''), byId.get(id)];
    if (heard === id) player.stop();
    else if (!before) toggle(id);
    else if (track) {
      setChangeInto(id);
      player.playTransition(before, track);
    }
  };

  /** The cursor is on this track now, so the track goes into the deck. While a track sounds, `next` starts the sound of this one. */
  const follow = (id: TrackId, next?: (id: TrackId) => void) => {
    const sounds = heard ?? playing.id;
    clearTimeout(rest.current);
    rest.current = window.setTimeout(() => {
      if (!player.state().playing) load(id);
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
