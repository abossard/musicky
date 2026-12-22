import { energyOf } from '../../../core/fit';
import type { Label, Track, TrackId } from '../../../core/types';
import type { Point } from './camera';

/** The measured differences that a person can hear, with the words for more and for less. */
const DIFFERENCES: { value: (track: Track) => number; more: string; less: string }[] = [
  { value: (t) => t.grid.bpm, more: 'faster', less: 'slower' },
  { value: energyOf, more: 'more energy', less: 'less energy' },
  { value: (t) => t.vocals ?? 0, more: 'more vocals', less: 'fewer vocals' },
  { value: share('drop'), more: 'longer drops', less: 'shorter drops' },
  { value: share('breakdown'), more: 'longer breaks', less: 'shorter breaks' },
  { value: share('intro'), more: 'longer intros', less: 'shorter intros' },
];

function share(label: Label) {
  return (track: Track) => track.sections.reduce((sum, s) => sum + (s.label === label ? s.end - s.start : 0), 0) / Math.max(1, track.bars);
}

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const deviation = (values: number[]) => Math.sqrt(mean(values.map((v) => (v - mean(values)) ** 2)));

type Placed = Track & Point;
const isPlaced = (track: Track): track is Placed => track.x != null && track.y != null;
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const centre = (points: Point[]): Point => ({ x: mean(points.map((p) => p.x)), y: mean(points.map((p) => p.y)) });
const farthest = (from: Point, points: Placed[]) => points.reduce((best, p) => (gap(from, p) > gap(from, best) ? p : best));

/** Two groups of near points (k-means). It starts at two points that are far apart, so the same input gives the same result. */
function twoParts(points: Placed[]): [Placed[], Placed[]] {
  const first = farthest(centre(points), points);
  let centres: [Point, Point] = [first, farthest(first, points)];
  let parts: [Placed[], Placed[]] = [points, []];
  for (let step = 0; step < 50; step++) {
    const next: [Placed[], Placed[]] = [[], []];
    for (const p of points) next[gap(p, centres[0]) <= gap(p, centres[1]) ? 0 : 1].push(p);
    const stable = next[0].length === parts[0].length && next[0].every((p, i) => p === parts[0][i]);
    parts = next;
    if (stable || !parts[1].length) break;
    centres = [centre(parts[0]), centre(parts[1])];
  }
  return parts;
}

/** The names for the strongest differences of `part` against `rest`, strongest first. */
function differences(part: Track[], rest: Track[]): string[] {
  return DIFFERENCES.map(({ value, more, less }) => {
    const a = part.map(value);
    const b = rest.map(value);
    const spread = deviation([...a, ...b]);
    const size = spread ? (mean(a) - mean(b)) / spread : 0;
    return { word: size > 0 ? more : less, size: Math.abs(size) };
  })
    .filter((d) => d.size > 0)
    .sort((a, b) => b.size - a.size)
    .map((d) => d.word);
}

/**
 * Split the tracks of one sound group into two. The smaller part gets a new name that says how it is different.
 * Null: the tracks have no different positions on the map.
 */
export function splitGroup(tracks: Track[], name: string, usedNames: readonly string[]): { ids: TrackId[]; name: string } | null {
  const placed = tracks.filter(isPlaced);
  if (placed.length < 2) return null;
  const [part, rest] = twoParts(placed).sort((a, b) => a.length - b.length);
  if (!part.length) return null;
  const [base] = name.split(', ');
  const wanted = [...differences(part, rest), 'second part'].map((word) => `${base}, ${word}`);
  const free = wanted.find((n) => !usedNames.includes(n)) ?? `${name} ${usedNames.length + 1}`;
  return { ids: part.map((t) => t.id), name: free };
}
