import { useCallback, useRef, useState, type PointerEvent } from 'react';
import { barAt, barTime, clock, sectionAt } from '../../core/bars';
import type { Lane, Track } from '../../core/types';
import { Canvas } from '../Canvas';
import { barUnder, drawLanes, GUTTER, NAMES } from '../draw/strip';
import { player } from '../player';
import { dragTo, usePosition } from './position';

/** The full track in one picture, so it does not zoom or move. A drag moves the playhead. A click plays from a bar. A click on the name of a section plays from its start. */
export function Overview({ track, lanes, stems }: { track: Track; lanes: Record<Lane, string> | null; stems: boolean }) {
  const { sections, loud, bars, grid } = track;
  const box = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const left = stems ? GUTTER : 0;

  const draw = useCallback(
    (canvas: HTMLCanvasElement) => drawLanes(canvas, { lanes, sections, loud, bars, stems }),
    [lanes, sections, loud, bars, stems],
  );

  const shown = useRef(-1);
  const move = useCallback(
    (seconds: number) => {
      const bar = Math.max(0, Math.min(bars, barAt(grid, seconds)));
      head.current!.style.transform = `translateX(${(bar / bars) * 100}cqw)`;
      if (Math.floor(bar) === shown.current) return;
      shown.current = Math.floor(bar);
      box.current!.setAttribute('aria-valuenow', String(shown.current));
      box.current!.setAttribute('aria-valuetext', `${clock(seconds)}, bar ${shown.current}, ${sectionAt(sections, bar)?.label ?? ''}`);
    },
    [bars, grid, sections],
  );
  usePosition(track, move);

  const barAtPointer = (event: PointerEvent) => {
    const bar = Math.min(bars - 1, Math.floor(barUnder(box.current!, event.clientX, [0, bars], left)));
    const onName = event.clientY - box.current!.getBoundingClientRect().top < NAMES;
    return onName ? (sectionAt(sections, bar)?.start ?? bar) : bar;
  };
  const isDragging = (event: PointerEvent) => box.current!.hasPointerCapture(event.pointerId);

  return (
    <div
      ref={box}
      className="overview"
      role="slider"
      tabIndex={0}
      aria-label="Place in the track"
      aria-valuemin={0}
      aria-valuemax={bars}
      onPointerDown={(event) => {
        if (event.button !== 0 || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        dragTo(barTime(grid, barAtPointer(event)));
      }}
      onPointerMove={(event) => {
        if (!event.isPrimary) return;
        const bar = barAtPointer(event);
        setHover(bar);
        if (isDragging(event)) dragTo(barTime(grid, bar));
      }}
      onPointerUp={(event) => {
        if (!isDragging(event)) return;
        player.play(track, Math.max(0, barTime(grid, barAtPointer(event))));
        dragTo(null);
      }}
      onPointerCancel={() => dragTo(null)}
      onPointerLeave={() => setHover(null)}
    >
      <Canvas draw={draw} aria-hidden="true" />
      <div className="overview-area" style={{ left }}>
        {hover != null && <Hover track={track} bar={hover} />}
        <div ref={head} className="playhead" />
      </div>
    </div>
  );
}

function Hover({ track, bar }: { track: Track; bar: number }) {
  const section = sectionAt(track.sections, bar);
  const share = (bar / track.bars) * 100;
  const start = section?.start === bar && section.confidence != null ? `, start ${section.confidence}% sure` : '';
  return (
    <>
      <div className="overview-line" style={{ left: `${share}%` }} />
      <div className="overview-tip" style={{ left: `${share}%`, transform: `translateX(${-share}%)` }}>
        {section?.label}, bar {bar}, {clock(barTime(track.grid, bar))}
        {start}
      </div>
    </>
  );
}
