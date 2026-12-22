import { useEffect } from 'react';
import type { Track } from '../../core/types';
import { player } from '../player';
import { startOf } from '../player/plan';
import { editing } from './editing';

const isLoaded = (track: Track) => player.state().id === track.id;

/** The second where the track plays, or where it will start. While the person drags the playhead, it is the place under the pointer. */
export function positionOf(track: Track): number {
  const held = editing.now();
  return held.is === 'playhead' ? held.at : isLoaded(track) ? player.time() : startOf(track);
}

/**
 * Call `show` with the position of the track: on each frame while it plays, and after each change.
 * React does not render for this. Give a stable `show`.
 */
export function usePosition(track: Track, show: (seconds: number, plays: boolean) => void) {
  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      const plays = player.state().playing && isLoaded(track);
      show(positionOf(track), plays);
      if (plays) frame = requestAnimationFrame(update);
    };
    update();
    const stops = [player.subscribe(update), editing.subscribe(update)];
    return () => {
      cancelAnimationFrame(frame);
      stops.forEach((stop) => stop());
    };
  }, [track, show]);
}
