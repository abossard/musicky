import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { barAt } from '../../../core/bars';
import type { Grid, Probe, Track } from '../../../core/types';
import { Canvas } from '../../Canvas';
import { changeSpan, inside, type Span } from '../../draw/span';
import { barUnder, GUTTER } from '../../draw/strip';
import { watchGestures } from '../../gestures';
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

const LEAST_BARS = 4;

/**
 * The bars around the question. The person can move the picture and zoom it as the map.
 * When the question takes a bar as its answer, each bar is a target for the pointer and the keyboard.
 */
export function Picture({ probe, track, playing, onBar }: PictureProps) {
  const detail = useTrackDetail(track.id);
  const [pointed, setPointed] = useState<number | null>(null);
  const [from, to] = shownBars(probe, track);
  const box = useRef<HTMLDivElement>(null);
  /** The bars in view. A gesture changes them without React. */
  const view = useRef<Span>([from, to]);
  const chosen = answeredBar(probe.answer);
  const cursor = pointed ?? chosen ?? markBar(track.grid, probe.plays[0].mark) ?? from;

  const draw = useCallback(
    (canvas: HTMLCanvasElement) => {
      const plays = playing == null ? probe.plays : [probe.plays[playing]];
      drawExcerpt(canvas, {
        grid: track.grid,
        detail,
        sections: visibleSections(probe, track),
        bars: track.bars,
        range: view.current,
        heard: plays.map((play) => excerptBars(track.grid, play)),
        marks: marksOf(probe, track.grid),
      });
    },
    [probe, track, detail, playing],
  );

  const under = (event: { clientX: number }) => Math.min(track.bars - 1, Math.floor(barUnder(box.current!, event.clientX, view.current)));
  const newest = useRef({ draw, answer: onBar });
  useEffect(() => void (newest.current = { draw, answer: onBar }));
  useEffect(() => {
    const element = box.current!;
    const canvas = element.querySelector('canvas')!;
    return watchGestures(element, {
      onChange({ dx, zoom, at }) {
        const limits = { least: LEAST_BARS, most: track.bars };
        view.current = inside(changeSpan(view.current, element.clientWidth - GUTTER, { dx, zoom, at: { x: at.x - GUTTER, y: 0 } }, limits), track.bars);
        element.style.setProperty('--from', String(view.current[0]));
        element.style.setProperty('--size', String(view.current[1] - view.current[0]));
        newest.current.draw(canvas);
      },
      onTap: ({ x }) => probe.tap && newest.current.answer(under({ clientX: element.getBoundingClientRect().left + x })),
    });
    // The picture has the question as its key, so the question and the track stay the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
    onPointerMove: (event: PointerEvent) => event.pointerType === 'mouse' && setPointed(event.buttons ? null : under(event)),
    onPointerLeave: () => setPointed(null),
  };

  const place = (bar: number) => ({ '--bar': bar }) as CSSProperties;
  return (
    <div ref={box} className="excerpt well" data-tap={probe.tap} style={{ '--from': from, '--size': to - from } as CSSProperties} {...target}>
      <Canvas draw={draw} role="img" aria-label={`Bars ${from + 1} to ${to} of ${track.title}`} />
      <div className="excerpt-bars">
        {chosen != null && <div className="excerpt-chosen" style={place(chosen)}><span>your bar</span></div>}
        {pointed != null && pointed !== chosen && <div className="excerpt-pointed" style={place(pointed)}><span>bar {pointed + 1}</span></div>}
        {playing != null && <Playhead grid={track.grid} />}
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
function Playhead({ grid }: { grid: Grid }) {
  const line = useRef<HTMLDivElement>(null);
  // A layout effect ends together with the line, so no frame comes after it.
  useLayoutEffect(() => {
    let frame = 0;
    const move = () => {
      line.current!.style.setProperty('--bar', String(barAt(grid, player.time())));
      frame = requestAnimationFrame(move);
    };
    move();
    return () => cancelAnimationFrame(frame);
  }, [grid]);
  return <div ref={line} className="excerpt-playhead" />;
}
