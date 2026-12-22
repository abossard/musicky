import { useEffect } from 'react';
import type { Track } from '../../core/types';
import { player } from '../player';
import { startOf } from '../player/plan';

/** The place under the pointer while the person drags the playhead. */
let dragged: number | null = null;
const listeners = new Set<() => void>();

export function dragTo(seconds: number | null) {
  dragged = seconds;
  listeners.forEach((listener) => listener());
}

const isLoaded = (track: Track) => player.state().id === track.id;

/** The second where the track plays, or where it will start. */
export const positionOf = (track: Track) => dragged ?? (isLoaded(track) ? player.time() : startOf(track));

/**
 * Call `show` with the position of the track: on each frame while it plays, and after each change.
 * React does not render for this. Give a stable `show`.
 */
export function usePosition(track: Track, show: (seconds: number) => void) {
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      show(positionOf(track));
      if (player.state().playing && isLoaded(track)) frame = requestAnimationFrame(update);
    };
    update();
    listeners.add(update);
    const leave = player.subscribe(update);
    return () => {
      cancelAnimationFrame(frame);
      listeners.delete(update);
      leave();
    };
  }, [track, show]);
}
