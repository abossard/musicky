import { useCallback, useEffect, useMemo, useRef, type PointerEvent } from 'react';
import { barLength, barTime } from '../../core/bars';
import type { Section, Track, TrackDetail } from '../../core/types';
import { COLOR, DIM, GROUND, INK, prepare } from '../draw/strip';
import { player } from '../player';
import { dragTo, positionOf, usePosition } from './position';

/** The waveform around the playhead. The playhead stays in the middle, and the sound moves below it. Pull it to go to a different place. */
export function Zoom({ track, detail }: { track: Track; detail: TrackDetail | null }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const pulled = useRef<{ x: number; seconds: number } | null>(null);
  const picture = useMemo(() => ({ track, peaks: detail && decode(detail.peaks), rate: detail?.peakRate ?? 1, cues: detail?.virtualDjCues ?? [] }), [track, detail]);

  const draw = useCallback((seconds: number) => drawZoom(canvas.current!, picture, seconds), [picture]);
  usePosition(track, draw);
  useEffect(() => {
    const observer = new ResizeObserver(() => draw(positionOf(track)));
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [draw, track]);

  const secondsAt = (event: PointerEvent) => {
    const { x, seconds } = pulled.current!;
    const moved = x - event.clientX;
    const wanted = seconds + moved / pixelsPerSecond(event.currentTarget.clientWidth, track);
    return Math.max(0, Math.min(track.duration, wanted));
  };
  return (
    <canvas
      ref={canvas}
      className="zoom"
      role="img"
      aria-label="Waveform near the playhead"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        pulled.current = { x: event.clientX, seconds: positionOf(track) };
        dragTo(pulled.current.seconds);
      }}
      onPointerMove={(event) => pulled.current && dragTo(secondsAt(event))}
      onPointerUp={(event) => {
        if (!pulled.current) return;
        const isClick = Math.abs(event.clientX - pulled.current.x) < 4;
        const middle = event.currentTarget.getBoundingClientRect().left + event.currentTarget.clientWidth / 2;
        const to = isClick ? pulled.current.seconds + (event.clientX - middle) / pixelsPerSecond(event.currentTarget.clientWidth, track) : secondsAt(event);
        pulled.current = null;
        player.seek(track, Math.max(0, Math.min(track.duration, to)));
        dragTo(null);
      }}
      onPointerCancel={() => {
        pulled.current = null;
        dragTo(null);
      }}
    />
  );
}

const decode = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));

const pixelsPerSecond = (width: number, track: Track) => Math.max(72, width / 16) / barLength(track.grid);

interface Picture {
  track: Track;
  peaks: Uint8Array | null;
  rate: number;
  cues: TrackDetail['virtualDjCues'];
}

/** Space for the bar numbers. */
const TOP = 20;

function drawZoom(canvas: HTMLCanvasElement, { track, peaks, rate, cues }: Picture, seconds: number) {
  if (!canvas.clientWidth) return;
  const { g, width, height } = prepare(canvas);
  const { grid, sections, bars } = track;
  const scale = pixelsPerSecond(width, track);
  const x = (time: number) => width / 2 + (time - seconds) * scale;
  const first = seconds - width / 2 / scale;
  const last = seconds + width / 2 / scale;
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textBaseline = 'middle';

  const middle = TOP + (height - TOP) / 2;
  const half = (height - TOP) / 2;
  if (peaks) {
    const wave = wavePath(peaks, rate, first, last, x, middle, half);
    for (const s of withEdges(sections, bars)) {
      const from = Math.max(0, x(s.start === 0 ? 0 : barTime(grid, s.start)));
      const to = Math.min(width, s.end === bars ? width : x(barTime(grid, s.end)));
      if (to <= from) continue;
      g.save();
      g.beginPath();
      g.rect(from, TOP, to - from, height - TOP);
      g.clip();
      g.fillStyle = COLOR[s.label];
      g.fill(wave);
      g.restore();
    }
  }

  const beat = grid.period;
  for (let n = Math.max(0, Math.ceil((first - grid.firstDownbeat) / beat)); n <= bars * 4; n++) {
    const time = grid.firstDownbeat + n * beat;
    if (time > last) break;
    const isBar = n % 4 === 0;
    g.fillStyle = INK;
    g.globalAlpha = isBar ? 0.55 : 0.16;
    g.fillRect(Math.round(x(time)), isBar ? TOP - 6 : TOP + 6, 1, height);
    g.globalAlpha = 1;
    if (!isBar) continue;
    g.fillStyle = DIM;
    g.fillText(String(n / 4), Math.round(x(time)) + 5, TOP / 2);
  }

  for (const cue of cues) {
    if (cue.time < first - 20 || cue.time > last) continue;
    const at = Math.round(x(cue.time));
    const text = cue.name || String(cue.number ?? 'cue');
    g.fillStyle = INK;
    g.fillRect(at, TOP, 2, height - TOP);
    g.fillRect(at, height - 20, g.measureText(text).width + 12, 20);
    g.fillStyle = GROUND;
    g.fillText(text, at + 6, height - 9);
  }

  g.fillStyle = GROUND;
  g.fillRect(width / 2 - 2, 0, 4, height);
  g.fillStyle = INK;
  g.fillRect(width / 2 - 1, 0, 2, height);
}

/** The first section also covers the sound before bar 0. */
const withEdges = (sections: Section[], bars: number) => sections.map((s, i) => ({ ...s, start: i ? s.start : 0, end: i === sections.length - 1 ? bars : s.end }));

function wavePath(peaks: Uint8Array, rate: number, first: number, last: number, x: (time: number) => number, middle: number, half: number): Path2D {
  const from = Math.max(0, Math.floor(first * rate) - 1);
  const to = Math.min(peaks.length - 1, Math.ceil(last * rate) + 1);
  const path = new Path2D();
  const size = (i: number) => Math.max(1, (peaks[i] / 255) * half);
  path.moveTo(x(from / rate), middle);
  for (let i = from; i <= to; i++) path.lineTo(x(i / rate), middle - size(i));
  for (let i = to; i >= from; i--) path.lineTo(x(i / rate), middle + size(i));
  path.closePath();
  return path;
}
