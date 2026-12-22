import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { barAt } from '../../../core/bars';
import type { Grid, Probe, Track } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { barUnder } from '../../draw/strip';
import { player } from '../../player';
import { useTrackDetail } from '../../trackDetail';
import { drawExcerpt } from './drawExcerpt';
import { answeredBar, excerptBars, markBar, shownBars, visibleSections } from './probe';

interface PictureProps {
  probe: Probe;
  track: Track;
  /** The number of the excerpt that plays now, or null. */
  playing: number | null;
  onBar: (bar: number) => void;
}

/** The bars around the question. When the question takes a bar as its answer, each bar is a target for the pointer and the keyboard. */
export function Picture({ probe, track, playing, onBar }: PictureProps) {
  const detail = useTrackDetail(track.id);
  const [pointed, setPointed] = useState<number | null>(null);
  const range = shownBars(probe, track);
  const [from, to] = range;
  const chosen = answeredBar(probe.answer);
  const width = 100 / (to - from);
  const cursor = pointed ?? chosen ?? markBar(track.grid, probe.plays[0].mark) ?? from;

  const draw = useCallback(
    (canvas: HTMLCanvasElement) => {
      const plays = playing == null ? probe.plays : [probe.plays[playing]];
      drawExcerpt(canvas, {
        grid: track.grid,
        detail,
        sections: visibleSections(probe, track),
        range: shownBars(probe, track),
        heard: plays.map((play) => excerptBars(track.grid, play)),
        marks: marksOf(probe, track.grid),
      });
    },
    [probe, track, detail, playing],
  );

  const under = (event: PointerEvent) => Math.min(to - 1, Math.floor(barUnder(event.currentTarget as HTMLElement, event.clientX, range)));
  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === 'Enter') onBar(cursor);
    else if (step) setPointed(Math.max(from, Math.min(to - 1, cursor + step)));
    else return;
    event.preventDefault();
  };
  const target = probe.tap && {
    role: 'slider',
    tabIndex: 0,
    'aria-label': 'Bar where it starts. Use the left and right keys, then Enter',
    'aria-valuemin': from + 1,
    'aria-valuemax': to,
    'aria-valuenow': cursor + 1,
    'aria-valuetext': `Bar ${cursor + 1}`,
    onKeyDown: keys,
    onBlur: () => setPointed(null),
    onPointerMove: (event: PointerEvent) => event.pointerType === 'mouse' && setPointed(under(event)),
    onPointerLeave: () => setPointed(null),
    onClick: (event: React.MouseEvent) => onBar(under(event as unknown as PointerEvent)),
  };

  return (
    <div className="excerpt well" data-tap={probe.tap} {...target}>
      <Canvas draw={draw} role="img" aria-label={`Bars ${from + 1} to ${to} of ${track.title}`} />
      <div className="excerpt-bars">
        {chosen != null && <div className="excerpt-chosen" style={{ left: `${(chosen - from) * width}%`, width: `${width}%` }}><span>your bar</span></div>}
        {pointed != null && pointed !== chosen && <div className="excerpt-pointed" style={{ left: `${(pointed - from) * width}%`, width: `${width}%` }}><span>bar {pointed + 1}</span></div>}
        {playing != null && <Playhead grid={track.grid} range={range} />}
      </div>
    </div>
  );
}

function marksOf(probe: Probe, grid: Grid) {
  const marks = probe.plays.map((play) => ({ bar: markBar(grid, play.mark), name: probe.question === 'ab' ? play.id.toUpperCase() : '' }));
  const shown = marks.filter((mark): mark is { bar: number; name: string } => mark.bar != null);
  // Two excerpts of the same bars differ only in the sound, so one plain marker is enough.
  return shown.length === 2 && shown[0].bar === shown[1].bar ? [{ bar: shown[0].bar, name: '' }] : shown;
}

/** A line that follows the sound. It moves without a new render. */
function Playhead({ grid, range: [from, to] }: { grid: Grid; range: [number, number] }) {
  const line = useRef<HTMLDivElement>(null);
  // A layout effect ends together with the line, so no frame comes after it.
  useLayoutEffect(() => {
    let frame = 0;
    const move = () => {
      const share = (barAt(grid, player.time()) - from) / (to - from);
      line.current!.style.transform = `translateX(${Math.max(0, Math.min(1, share)) * 100}%)`;
      frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [grid, from, to]);
  return <div ref={line} className="excerpt-playhead" />;
}
