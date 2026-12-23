import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { barAt, barTime } from '../../../core/bars';
import type { Grid, Probe, Track } from '../../../core/types';
import type { Span } from '../../draw/span';
import { watchGestures, type Point } from '../../gestures';
import { player } from '../../player';
import { useCurve } from '../../trackCurve';
import { m } from '../../words';
import { createWave, type Wave } from '../../wave';
import { answeredBar, excerptBars, markBar, shownBars, visibleSections } from './probe';

interface PictureProps {
  probe: Probe;
  track: Track;
  /** The number of the excerpt that plays now, or null. */
  playing: number | null;
  onBar: (bar: number) => void;
}

/**
 * The bars around the question. The person can move the picture and zoom it as the map.
 * When the question takes a bar as its answer, each bar is a target for the pointer and the keyboard.
 */
export function Picture({ probe, track, playing, onBar }: PictureProps) {
  const { grid } = track;
  const curve = useCurve(track.id);
  const [pointed, setPointed] = useState<number | null>(null);
  const [from, to] = shownBars(probe, track);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const wave = useRef<Wave>(null);
  /** The seconds in view. A gesture changes them without React. */
  const view = useRef<Span>([barTime(grid, from), barTime(grid, to)]);
  const chosen = answeredBar(probe.answer);
  const cursor = pointed ?? chosen ?? markBar(grid, probe.plays[0].mark) ?? from;

  const picture = useMemo(() => {
    const plays = playing == null ? probe.plays : [probe.plays[playing]];
    const heard = plays.map((play): Span => {
      const [start, end] = excerptBars(grid, play);
      return [barTime(grid, start), barTime(grid, end)];
    });
    return { track: { ...track, sections: visibleSections(probe, track) }, curve, question: { places: placesOf(probe, grid), heard, answer: chosen } };
  }, [probe, track, grid, curve, playing, chosen]);
  const look = useCallback(() => {
    const [start, end] = view.current;
    wave.current!.look({ from: start, to: end, playhead: playing == null ? null : player.time(), touch: pointed == null || pointed === chosen ? null : { on: 'bar', bar: pointed } });
  }, [playing, pointed, chosen]);
  const barUnder = (at: Point) => Math.max(0, Math.min(track.bars - 1, Math.floor(barAt(grid, wave.current!.at(at).seconds))));

  const newest = useRef({ look, answer: onBar });
  useEffect(() => void (newest.current = { look, answer: onBar }));
  useEffect(() => {
    const drawn = (wave.current = createWave(canvas.current!, 'detail'));
    const stopWatching = watchGestures(box.current!, {
      onChange(change) {
        view.current = drawn.move(view.current, change);
        newest.current.look();
      },
      onTap: (at) => probe.tap && newest.current.answer(barUnder(at)),
    });
    return () => {
      stopWatching();
      drawn.dispose();
    };
    // The picture has the question as its key, so the question and the track stay the same.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => wave.current!.show(picture), [picture]);
  useEffect(() => {
    look();
    if (playing == null) return;
    let frame = requestAnimationFrame(function follow() {
      look();
      frame = requestAnimationFrame(follow);
    });
    return () => cancelAnimationFrame(frame);
  }, [look, playing]);

  const keys = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (event.key === 'Enter') onBar(cursor);
    else if (step) setPointed(Math.max(from, Math.min(to - 1, cursor + step)));
    else return;
    event.preventDefault();
  };
  const point = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    const { left, top } = box.current!.getBoundingClientRect();
    setPointed(event.buttons ? null : barUnder({ x: event.clientX - left, y: event.clientY - top }));
  };
  const target = probe.tap && {
    role: 'slider',
    tabIndex: 0,
    'aria-label': m.check_start_bar(),
    'aria-valuemin': from + 1,
    'aria-valuemax': to,
    'aria-valuenow': cursor + 1,
    'aria-valuetext': m.check_bar({ bar: cursor + 1 }),
    onKeyDown: keys,
    onBlur: () => setPointed(null),
    onPointerMove: point,
    onPointerLeave: () => setPointed(null),
  };
  return (
    <div ref={box} className="excerpt" data-tap={probe.tap} {...target}>
      <canvas ref={canvas} role="img" aria-label={m.check_bars({ from: from + 1, to, title: track.title })} />
    </div>
  );
}

function placesOf(probe: Probe, grid: Grid) {
  const places = probe.plays.flatMap((play) => {
    const bar = markBar(grid, play.mark);
    return bar == null ? [] : [{ seconds: barTime(grid, bar), name: probe.question === 'ab' ? play.id.toUpperCase() : '' }];
  });
  // Two excerpts of the same bars differ only in the sound, so one plain marker is enough.
  return places.length === 2 && places[0].seconds === places[1].seconds ? [{ ...places[0], name: '' }] : places;
}
