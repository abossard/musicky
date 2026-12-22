import { barTime, level } from '../../../core/bars';
import type { Grid, Label, Lane, Section, TrackDetail } from '../../../core/types';
import { peaksOf } from '../../draw/peaks';
import type { Span } from '../../draw/span';
import { COLOR, DIM, GROUND, GUTTER, INK, prepare } from '../../draw/strip';

export interface Mark {
  bar: number;
  /** One letter, or nothing when there is only one mark. */
  name: string;
}

export interface ExcerptPicture {
  grid: Grid;
  detail: TrackDetail | null;
  sections: Section[];
  /** The number of bars in the track. */
  bars: number;
  /** The bars in view. */
  range: Span;
  /** The parts that the person hears. The rest is darker. */
  heard: [number, number][];
  marks: Mark[];
}

const STEMS: [Lane, string][] = [['kick', 'kick'], ['bass', 'bass'], ['hihat', 'hats'], ['vocal', 'vocal'], ['instruments', 'melody']];
const TOP = 28;
const FAINT = 0.32;

/** The bars around a question. Each column is one step of the beat, so the rhythm is visible. */
export function drawExcerpt(canvas: HTMLCanvasElement, { grid, detail, sections, bars, range: [from, to], heard, marks }: ExcerptPicture) {
  const { g, width, height } = prepare(canvas);
  const barWidth = (width - GUTTER) / (to - from);
  const row = Math.min(17, (height - TOP) * 0.095);
  const base = height - row * STEMS.length - 8;
  const x = (bar: number) => GUTTER + (bar - from) * barWidth;
  const strength = (bar: number) => (heard.some(([start, end]) => bar + 0.01 >= start && bar < end - 0.01) ? 1 : FAINT);
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textBaseline = 'middle';
  const firstBar = Math.max(0, Math.floor(from));
  const lastBar = Math.min(bars, Math.ceil(to));

  // A bar that is only partly in view must not cover the names at the left side.
  g.save();
  g.beginPath();
  g.rect(GUTTER, 0, width - GUTTER, height);
  g.clip();
  if (detail) {
    const peaks = peaksOf(detail);
    const loudest = peaks.reduce((a, b) => Math.max(a, b), 1);
    const steps = [16, 8, 4, 2].find((n) => barWidth / n >= 3) ?? 1;
    const sampleAt = (bar: number) => Math.max(0, Math.round(barTime(grid, bar) * detail.peakRate));
    for (let step = firstBar * steps; step < lastBar * steps; step++) {
      const bar = step / steps;
      const part = peaks.subarray(sampleAt(bar), Math.max(sampleAt(bar) + 1, sampleAt(bar + 1 / steps)));
      const h = Math.max(2, (Math.max(0, ...part) / loudest) * (base - TOP));
      g.globalAlpha = strength(bar);
      g.fillStyle = colorAt(sections, bar);
      g.fillRect(x(bar), base - h, barWidth / steps - 1, h);
    }
    for (let bar = firstBar; bar < lastBar; bar++) {
      STEMS.forEach(([lane], i) => {
        g.globalAlpha = (0.1 + 0.9 * level(detail.lanes[lane], bar)) * strength(bar);
        g.fillStyle = INK;
        g.fillRect(x(bar), base + 8 + i * row, barWidth - 1, row - 3);
      });
    }
    g.globalAlpha = 1;
  }

  g.fillStyle = GROUND;
  if (barWidth > 12) for (let bar = firstBar + 1; bar < lastBar; bar++) g.fillRect(x(bar) - 1.5, TOP, 1.5, base - TOP);

  for (const section of sections) {
    const start = Math.max(section.start, from);
    const end = Math.min(section.end, to);
    if (end <= start) continue;
    const space = (end - start) * barWidth;
    const left = x(start) + (marks.some((mark) => mark.bar === start) ? 13 : 0);
    const name = g.measureText(section.label).width;
    g.fillStyle = COLOR[section.label];
    g.fillRect(x(start), 0, space - 2, 3);
    if (space < name + 18) continue;
    g.fillStyle = INK;
    g.fillText(section.label, left, 14);
    if (section.confidence == null || space < name + 66) continue;
    g.fillStyle = DIM;
    g.fillText(`${section.confidence}% sure`, left + name + 7, 14);
  }

  g.restore();
  g.fillStyle = DIM;
  STEMS.forEach(([, name], i) => g.fillText(name, 8, base + 8 + i * row + (row - 3) / 2 + 1));

  for (const mark of marks) if (mark.bar >= from && mark.bar <= to) drawMark(g, x(mark.bar), height, mark.name);
}

function drawMark(g: CanvasRenderingContext2D, x: number, height: number, name: string) {
  g.fillStyle = GROUND;
  g.fillRect(x - 3.5, 18, 7, height - 18);
  g.fillStyle = INK;
  g.fillRect(x - 1.5, 18, 3, height - 18);
  g.beginPath();
  if (name) {
    g.roundRect(x - 11, 4, 22, 20, 4);
    g.fill();
    g.fillStyle = GROUND;
    g.fillText(name, x - g.measureText(name).width / 2, 15);
  } else {
    g.moveTo(x - 8, 17);
    g.lineTo(x + 8, 17);
    g.lineTo(x, 28);
    g.fill();
  }
}

const colorAt = (sections: Section[], bar: number): string => {
  const label: Label | undefined = sections.find((s) => bar >= s.start && bar < s.end)?.label;
  return label ? COLOR[label] : DIM;
};
