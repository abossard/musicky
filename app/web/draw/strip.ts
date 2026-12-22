import { level, sectionAt } from '../../core/bars';
import { COLOR, type Lane, type Section, type Track } from '../../core/types';
import type { Span } from './span';

export { COLOR };
export const INK = '#f4efe3';
export const DIM = '#b5ae9c';
export const GROUND = '#171613';

/** Fit the canvas to the pixels of the screen, and return a clean context in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; width: number; height: number } {
  const ratio = devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const g = canvas.getContext('2d')!;
  // A new size clears the canvas too, but it needs new memory each time.
  if (canvas.width !== Math.round(width * ratio)) canvas.width = Math.round(width * ratio);
  if (canvas.height !== Math.round(height * ratio)) canvas.height = Math.round(height * ratio);
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, width, height);
  return { g, width, height };
}

/** The small picture of a track: its height is the loudness of each bar, its colour is the section. One column for each pixel of the screen, so there are no gaps. */
export function drawStrip(canvas: HTMLCanvasElement, track: Track) {
  const { g, height } = prepare(canvas);
  const pixel = 1 / (devicePixelRatio || 1);
  for (let i = 0; i < canvas.width; i++) {
    const bar = Math.floor((i * track.bars) / canvas.width);
    const h = Math.max(0.06, level(track.loud, bar)) * height;
    g.fillStyle = COLOR[sectionAt(track.sections, bar)?.label ?? 'intro'];
    g.fillRect(i * pixel, height - h, pixel, h);
  }
}

const STEMS: { lane: Lane; name: string }[] = [
  { lane: 'kick', name: 'kick' },
  { lane: 'bass', name: 'bass' },
  { lane: 'hihat', name: 'hats' },
  { lane: 'vocal', name: 'vocal' },
  { lane: 'instruments', name: 'melody' },
];
/** Space for the names of the stems at the left side. */
export const GUTTER = 62;
/** Space for the names of the sections at the top. */
export const NAMES = 24;

export interface LanesOptions {
  lanes: Record<Lane, string> | null;
  sections: Section[];
  loud: string;
  bars: number;
  /** Without the stems, the picture has no names at its left side. */
  stems: boolean;
}

/** The large picture: section names, loudness, and one row for each stem. */
export function drawLanes(canvas: HTMLCanvasElement, { lanes, sections, loud, bars, stems }: LanesOptions) {
  const { g, width, height } = prepare(canvas);
  const left = stems ? GUTTER : 0;
  const rows = stems ? STEMS : [];
  const column = (width - left) / bars;
  const top = NAMES;
  const row = Math.min(17, (height - top) * 0.105);
  const waveHeight = stems ? height - top - row * STEMS.length - 10 : height - top;
  const ratio = devicePixelRatio || 1;
  const x = (bar: number) => Math.round((left + bar * column) * ratio) / ratio;
  const gap = column > 3 ? 1 : 0;
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textBaseline = 'middle';
  for (let bar = 0; bar < bars; bar++) {
    const h = Math.max(0.04, level(loud, bar)) * waveHeight;
    g.fillStyle = COLOR[sectionAt(sections, bar)?.label ?? 'intro'];
    g.fillRect(x(bar), top + waveHeight - h, x(bar + 1) - x(bar) - gap, h);
    g.fillStyle = INK;
    rows.forEach(({ lane }, i) => {
      g.globalAlpha = 0.1 + 0.9 * (lanes ? level(lanes[lane], bar) : 0);
      g.fillRect(x(bar), top + waveHeight + 6 + i * row, x(bar + 1) - x(bar) - gap, row - 3);
    });
    g.globalAlpha = 1;
  }
  g.fillStyle = DIM;
  rows.forEach(({ name }, i) => g.fillText(name, 0, top + waveHeight + 6 + i * row + (row - 3) / 2 + 1));
  for (const s of sections) {
    const space = (s.end - s.start) * column;
    const text = g.measureText(s.label).width;
    g.fillStyle = COLOR[s.label];
    g.fillRect(x(s.start), 0, Math.max(space - 2, 1), 3);
    if (space > text + 6) {
      g.fillStyle = INK;
      g.fillText(s.label, x(s.start), 13);
    }
    if (s.confidence != null && space > text + 48) {
      g.fillStyle = DIM;
      g.fillText(`${s.confidence}%`, x(s.start) + text + 7, 13);
    }
  }
}

/** The bar under a pointer in a picture with names at its left side. */
export function barUnder(canvas: HTMLElement, clientX: number, [from, to]: Span, gutter = GUTTER): number {
  const box = canvas.getBoundingClientRect();
  const share = (clientX - box.left - gutter) / (box.width - gutter);
  return from + Math.max(0, Math.min(1, share)) * (to - from);
}
