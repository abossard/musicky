import { IconArrowRight } from '@tabler/icons-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import type { Track } from '../../core/types';
import { sourceOf } from '../store';
import { useCurve } from '../trackCurve';
import { useTrackDetail } from '../trackDetail';
import { useOpen } from './editing';
import { FullWave } from './FullWave';
import { usePosition } from './position';
import { createSurface, type Surface } from './surface';
import { m } from '../words';

/** The picture of the track: the detail around the playhead, and the full track below it. A tap plays from a place, a drag of a border moves it. */
export function Wave({ track }: { track: Track }) {
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const surface = useRef<Surface>(null);
  const curve = useCurve(track.id);
  const found = useTrackDetail(track)?.virtualDjCues;
  const cues = useMemo(() => found?.map(({ name, number, time }) => ({ name: name || m.deck_cue({ number: number ?? '' }), seconds: time })), [found]);
  const source = sourceOf(track.id) ?? track;
  const otherGrid = useOpen().is === 'grid' ? track.virtualDjGrid : null;

  useLayoutEffect(() => {
    surface.current = createSurface({ box: box.current!, canvas: canvas.current!, back: back.current! });
    return () => surface.current!.dispose();
  }, []);
  useEffect(() => surface.current!.show({ track, source, curve, otherGrid, cues }), [track, source, curve, otherGrid, cues]);
  usePosition(track, useCallback((seconds, plays) => surface.current!.goTo(seconds, plays), []));

  return (
    <div ref={box} className="wave" role="slider" tabIndex={0} aria-label={m.deck_position()} aria-valuemin={0} aria-valuemax={track.bars}>
      <canvas ref={canvas} aria-hidden="true" />
      <button ref={back} className="wave-back" data-side="" tabIndex={-1} onClick={() => surface.current!.back()}>
        {m.deck_playhead()} <IconArrowRight size={16} stroke={2} />
      </button>
      {!curve && <FullWave track={track} />}
    </div>
  );
}
