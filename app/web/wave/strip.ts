import { barTime } from '../../core/bars';
import type { Track } from '../../core/types';
import { GROUND, LINE, mix, SECTION } from './look';
import { drawSteps } from './steps';

const RIBBON = 5;

/** The small picture of a track for lists: the song is up, the beat is down, the sections are the dark ground and the line below. */
export function drawStrip(canvas: HTMLCanvasElement, track: Track) {
  const ratio = devicePixelRatio || 1;
  const [width, height] = [Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio)];
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const g = canvas.getContext('2d')!;
  g.fillStyle = GROUND;
  g.fillRect(0, 0, width, height);
  const ribbon = Math.round(RIBBON * ratio);
  const wave = height - ribbon - Math.round(ratio);
  const { grid, sections, duration } = track;
  const x = (seconds: number) => Math.round((Math.max(0, seconds) / duration) * width);
  for (const s of sections) {
    const a = s.start ? x(barTime(grid, s.start)) : 0;
    const b = x(barTime(grid, s.end));
    g.fillStyle = mix(GROUND, SECTION[s.label], 0.26);
    g.fillRect(a, 0, b - a, wave);
    g.fillStyle = SECTION[s.label];
    g.fillRect(a, height - ribbon, Math.max(1, b - a - Math.round(ratio / 2)), ribbon);
  }
  const end = x(barTime(grid, sections.at(-1)?.end ?? 0));
  if (width - end > 6 * ratio) hatch(g, end, width - end, height, ratio);
  drawSteps(g, track, { box: { x: 0, y: 0, width, height: wave }, column: 0, columnsPerSecond: width / duration, ratio, small: true });
}

/** Diagonal lines say: the analysis has nothing here. */
export function hatch(g: CanvasRenderingContext2D, x: number, width: number, height: number, ratio = 1, y = 0) {
  g.save();
  g.beginPath();
  g.rect(x, y, width, height);
  g.clip();
  g.strokeStyle = LINE;
  g.lineWidth = ratio;
  g.beginPath();
  for (let i = -height; i < Math.min(width, 4000); i += 8 * ratio) {
    g.moveTo(x + i, y + height);
    g.lineTo(x + i + height, y);
  }
  g.stroke();
  g.restore();
}
