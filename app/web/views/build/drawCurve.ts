import { energyCurve } from '../../../core/draft';
import { energyOf } from '../../../core/fit';
import type { Track } from '../../../core/types';
import { DIM, INK, prepare } from '../../draw/strip';
import type { Row } from './order';

const PAPER = '#211f1b';
const LINE = '#413d34';

/** One track on the energy curve. `x` is the middle of the track in the time of the set, 0 to 1. */
export interface Point {
  x: number;
  energy: number;
  known: boolean;
}

export type TrackPoint = Point & { track: Track; place: number };

/** Tracks that left the library have no point. */
export function curvePoints(rows: Row[], seconds: number): TrackPoint[] {
  let before = 0;
  return rows.flatMap(({ track, place }) => {
    if (!track) return [];
    const x = (before + track.duration / 2) / seconds;
    before += track.duration;
    return { track, place, x, energy: energyOf(track), known: track.energy != null };
  });
}

/** The energy that a draft with so many tracks follows. */
export const plannedPoints = (count: number, phases: string[]): Point[] => energyCurve(count, phases).map((energy, i) => ({ x: (i + 0.5) / count, energy, known: true }));

export const nearest = <P extends Point>(points: P[], x: number) => points.reduce((best, p) => (Math.abs(p.x - x) < Math.abs(best.x - x) ? p : best), points[0]);

const NUMBER_SPACE = 20;
const TOP = 26;
const BOTTOM = 10;

/** Energy over the time of the set. A hollow point is a track without a known energy. `ends` are the borders of the phases. */
export function drawCurve(canvas: HTMLCanvasElement, points: Point[], ends: number[], present?: Point, hover?: Point) {
  const { g, width, height } = prepare(canvas);
  const low = Math.min(4, ...points.map((p) => p.energy));
  const high = Math.max(8, ...points.map((p) => p.energy));
  const y = (energy: number) => TOP + (1 - (energy - low) / (high - low)) * (height - TOP - BOTTOM);

  g.fillStyle = LINE;
  for (const end of ends) g.fillRect(Math.round(end * width) - 1, 0, 1, height);

  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.lineJoin = 'round';
  g.beginPath();
  for (const p of points) g.lineTo(p.x * width, y(p.energy));
  g.stroke();

  const space = width / points.length;
  g.font = '600 14px "Sofia Sans Variable", sans-serif';
  g.textAlign = 'center';
  for (const p of points) {
    const strong = p === present || p === hover;
    const radius = p === present ? 7 : p === hover ? 6 : Math.min(4, Math.max(2, space / 3));
    g.beginPath();
    g.arc(p.x * width, y(p.energy), radius, 0, 7);
    g.fillStyle = p.known ? INK : PAPER;
    g.fill();
    if (!p.known) g.stroke();
    if (space < NUMBER_SPACE && !strong) continue;
    g.fillStyle = strong ? INK : DIM;
    g.fillText(p.known ? String(p.energy) : '?', p.x * width, y(p.energy) - 11);
  }
}
