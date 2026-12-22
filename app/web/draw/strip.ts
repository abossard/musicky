import { level, sectionAt } from '../../core/bars';
import type { Label, Lane, Section, Track } from '../../core/types';

export const COLOR: Record<Label, string> = { intro: '#c98500', buildup: '#d95926', drop: '#3987e5', breakdown: '#199e70', outro: '#d55181' };
export const INK = '#f4efe3';
export const DIM = '#b5ae9c';
export const GROUND = '#171613';

/** Set the canvas to the pixels of the screen, and return a clean context in CSS pixels. */
export function prepare(canvas: HTMLCanvasElement): { g: CanvasRenderingContext2D; width: number; height: number } {
  const ratio = devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const g = canvas.getContext('2d')!;
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  return { g, width, height };
}

/** The small picture of a track: one column for each bar, its height is the loudness, its colour is the section. */
export function drawStrip(canvas: HTMLCanvasElement, track: Track) {
  const { g, width, height } = prepare(canvas);
  const column = width / track.bars;
  for (let bar = 0; bar < track.bars; bar++) {
    const h = Math.max(0.06, level(track.loud, bar)) * height;
    g.fillStyle = COLOR[sectionAt(track.sections, bar)?.label ?? 'intro'];
    g.fillRect(bar * column, height - h, Math.max(column - 0.6, 0.8), h);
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
  /** Bars to show: from, to (without the last). */
  range: [number, number];
  mark?: number | null;
  /** Without the stems, the picture has no names at its left side. */
  stems?: boolean;
}

/** The large picture: section names, loudness, and one row for each stem. */
export function drawLanes(canvas: HTMLCanvasElement, { lanes, sections, loud, range: [from, to], mark, stems = true }: LanesOptions) {
  const { g, width, height } = prepare(canvas);
  const left = stems ? GUTTER : 0;
  const rows = stems ? STEMS : [];
  const column = (width - left) / (to - from);
  const top = NAMES;
  const row = Math.min(17, (height - top) * 0.105);
  const waveHeight = stems ? height - top - row * STEMS.length - 10 : height - top;
  const x = (bar: number) => left + (bar - from) * column;
  const gap = column > 3 ? 1 : 0.4;
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textBaseline = 'middle';
  for (let bar = from; bar < to; bar++) {
    const h = Math.max(0.04, level(loud, bar)) * waveHeight;
    g.fillStyle = COLOR[sectionAt(sections, bar)?.label ?? 'intro'];
    g.fillRect(x(bar), top + waveHeight - h, Math.max(column - gap, 0.8), h);
    g.fillStyle = INK;
    rows.forEach(({ lane }, i) => {
      g.globalAlpha = 0.1 + 0.9 * (lanes ? level(lanes[lane], bar) : 0);
      g.fillRect(x(bar), top + waveHeight + 6 + i * row, Math.max(column - gap, 0.8), row - 3);
    });
    g.globalAlpha = 1;
  }
  g.fillStyle = DIM;
  rows.forEach(({ name }, i) => g.fillText(name, 0, top + waveHeight + 6 + i * row + (row - 3) / 2 + 1));
  for (const s of sections) {
    const start = Math.max(s.start, from);
    const end = Math.min(s.end, to);
    if (end <= start) continue;
    const space = (end - start) * column;
    const shift = start === mark ? 12 : 0;
    const text = g.measureText(s.label).width + shift;
    g.fillStyle = COLOR[s.label];
    g.fillRect(x(start), 0, Math.max(space - 2, 1), 3);
    if (space > text + 6) {
      g.fillStyle = INK;
      g.fillText(s.label, x(start) + shift, 13);
    }
    if (s.confidence != null && space > text + 48) {
      g.fillStyle = DIM;
      g.fillText(`${s.confidence}%`, x(start) + text + 7, 13);
    }
  }
  if (mark != null && mark >= from && mark <= to) {
    g.fillStyle = INK;
    g.fillRect(x(mark) - 1.5, 16, 3, height - 16);
    g.beginPath();
    g.moveTo(x(mark) - 8, 16);
    g.lineTo(x(mark) + 8, 16);
    g.lineTo(x(mark), 27);
    g.fill();
  }
}

/** The bar under a pointer in a picture made by drawLanes. */
export function barUnder(canvas: HTMLElement, clientX: number, [from, to]: [number, number], gutter = GUTTER): number {
  const box = canvas.getBoundingClientRect();
  const share = (clientX - box.left - gutter) / (box.width - gutter);
  return from + Math.max(0, Math.min(1, share)) * (to - from);
}
