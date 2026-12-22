import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { Track, TrackDetail } from '../../core/types';
import { watchGestures } from '../gestures';
import { player } from '../player';
import { usePosition } from './position';
import { createWaveform, type Waveform } from './waveform';

const DOUBLE_TAP_ZOOM = 2;

/** The waveform around the playhead. The person can move it and zoom it as the map. A tap plays from this place. */
export function Zoom({ track, detail }: { track: Track; detail: TrackDetail | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const waveform = useRef<Waveform | null>(null);
  const latest = useRef(track);

  useLayoutEffect(() => {
    latest.current = track;
    waveform.current ??= createWaveform(canvas.current!);
    waveform.current.show(track, detail);
  }, [track, detail]);
  const move = useCallback((seconds: number) => waveform.current!.goTo(seconds, player.state().playing && player.state().id === track.id), [track.id]);
  usePosition(track, move);
  useEffect(() => waveform.current!.paint(), [track, detail]);

  useEffect(() => {
    const wave = waveform.current!;
    const observer = new ResizeObserver(() => wave.paint());
    observer.observe(canvas.current!);
    const stop = watchGestures(canvas.current!, {
      onChange: (change) => wave.change(change),
      onTap: ({ x }) => player.play(latest.current, wave.tap(x)),
      onDoubleTap: (at) => wave.change({ dx: 0, dy: 0, zoom: DOUBLE_TAP_ZOOM, at }),
    });
    return () => {
      observer.disconnect();
      stop();
    };
  }, []);

  return <canvas ref={canvas} className="zoom" role="img" aria-label="Waveform. Drag it, or pinch to zoom. A click plays from this place." />;
}
