import { energyOf } from '../../../core/fit';
import type { Track } from '../../../core/types';

/** What the size and the brightness of a dot can show. */
export const MEASURES = { energy: 'Energy', tempo: 'Tempo', vocals: 'Vocals' } as const;
export type Measure = keyof typeof MEASURES;

const VALUE: Record<Measure, (track: Track) => number> = {
  energy: energyOf,
  tempo: (t) => t.grid.bpm,
  vocals: (t) => t.vocals ?? 0,
};

export interface ToneScale {
  /** Words for the darkest and the brightest dot. */
  low: string;
  high: string;
  tone(track: Track): number;
}

/** The scale covers almost all tracks. The few extreme tracks do not make all other dots look the same. */
export function toneScale(tracks: Track[], measure: Measure): ToneScale {
  const value = VALUE[measure];
  const values = Float64Array.from(tracks, value).sort();
  const at = (share: number) => values[Math.round(share * (values.length - 1))] ?? 0;
  const low = at(0.02);
  const high = at(0.98);
  const [from, to] = { energy: [`${low}`, `${high}`], tempo: [`${Math.round(low)}`, `${Math.round(high)} BPM`], vocals: ['few', 'many'] }[measure];
  return { low: from, high: to, tone: (track) => (high > low ? Math.min(1, Math.max(0, (value(track) - low) / (high - low))) : 0.5) };
}
