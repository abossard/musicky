import type { Grid, Label, Section, Track } from './types';

export const barLength = (grid: Grid) => grid.period * 4;
export const barTime = (grid: Grid, bar: number) => grid.firstDownbeat + bar * barLength(grid);
export const barAt = (grid: Grid, seconds: number) => (seconds - grid.firstDownbeat) / barLength(grid);

/** Exactly between two bars, the later one is nearest. Numbers have small errors, so a millionth of a bar less counts as between too: else two places at the same time can go to different bars. */
export const nearestBar = (grid: Grid, seconds: number) => Math.round(barAt(grid, seconds) + 1e-6);

export const sectionAt = (sections: Section[], bar: number): Section | undefined =>
  sections.find((s) => bar >= s.start && bar < s.end) ?? sections[bar < 0 ? 0 : sections.length - 1];

export const firstOf = (track: Track, label: Label) => track.sections.find((s) => s.label === label);

/** The bar where a preview starts to be interesting: the first drop, or the loudest section. */
export function highlightBar(track: Track): number {
  const drop = firstOf(track, 'drop');
  if (drop) return drop.start;
  return track.sections.reduce((best, s) => (s.energy > best.energy ? s : best), track.sections[0])?.start ?? 0;
}

/** The tempo as the person reads it: "126" or "124.5". */
export const bpmText = ({ grid: { bpm } }: Pick<Track, 'grid'>) => String(Math.round(bpm * 10) / 10);

export const level = (lane: string, bar: number) => Number(lane[bar] ?? 0) / 9;

export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
}

/** From this level on, a voice sings in the bar. Below it, there are only rests that the split into stems leaves. */
export const SINGS = 5;
