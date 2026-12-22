import { barAt, barTime, level } from './bars';
import type { Grid, Label, Section, Track } from './types';

/**
 * Non-destructive editing. The analysis, the MP3 file and VirtualDJ are sources: Musicky never changes them here.
 * An edit is a thin layer on top. `withEdit` shows the track with its edit, and without the edit the original is back.
 */
export interface TrackEdit {
  grid?: GridEdit;
  /** The start of each section, in seconds and in order. Seconds stay true when the beat grid changes. */
  sections?: SectionStart[];
}

export interface GridEdit {
  source: 'virtualdj' | 'person';
  bpm: number;
  /** Seconds between two beats. */
  period: number;
  /** The time of a beat that is a bar 1. */
  firstDownbeat: number;
}

export interface SectionStart {
  label: Label;
  at: number;
}

/** The same edit without empty parts, or null when nothing is left. */
export function tidy(edit: TrackEdit): TrackEdit | null {
  const { grid, sections } = edit;
  return grid || sections ? { ...(grid && { grid }), ...(sections && { sections }) } : null;
}

/** The first bar 1 that is not before the start of the file. */
function firstBar({ period, firstDownbeat }: GridEdit): number {
  const bar = period * 4;
  return firstDownbeat - Math.floor(firstDownbeat / bar + 1e-6) * bar;
}

const gridOf = (track: Track, edit: GridEdit): Grid => ({ bpm: edit.bpm, period: edit.period, firstDownbeat: firstBar(edit), confidence: track.grid.confidence });

/** Values that belong to bars, moved to the bars of another grid. Each new bar takes the value of the old bar at its middle. */
export function moveToGrid(lane: string, from: Grid, to: Grid, bars: number): string {
  return Array.from({ length: bars }, (_, bar) => lane[Math.max(0, Math.min(lane.length - 1, Math.floor(barAt(from, barTime(to, bar + 0.5)))))]).join('');
}

const mean = (lane: string, from: number, to: number) => {
  let sum = 0;
  for (let bar = from; bar < to; bar++) sum += level(lane, bar);
  return sum / Math.max(1, to - from);
};

/** Sections from their starts. A start snaps to the nearest bar. Two starts on one bar: the later one stays. */
function sectionsFrom(starts: SectionStart[], grid: Grid, bars: number, loud: string, originals: Section[]): Section[] {
  const placed = new Map<number, Label>();
  for (const { label, at } of starts) placed.set(Math.max(0, Math.min(bars - 1, Math.round(barAt(grid, at)))), label);
  const list = [...placed].sort(([a], [b]) => a - b).map(([start, label]) => ({ start, label }));
  if (list.length) list[0].start = 0;
  const bounds = list.map(({ start }, i) => ({ start, end: list[i + 1]?.start ?? bars }));
  const loudest = Math.max(...bounds.map(({ start, end }) => mean(loud, start, end)), 0.01);
  return list.map(({ label }, i) => {
    const { start, end } = bounds[i];
    const same = originals.find((s) => s.start === start && s.label === label);
    const energy = Math.max(1, Math.round((mean(loud, start, end) / loudest) * 10));
    // The person decided this start, so there is no doubt that a number could show.
    return same ? { ...same, end, energy } : { label, start, end, energy, confidence: null, nominal: false };
  });
}

export const startsOf = (track: Track): SectionStart[] => track.sections.map((s) => ({ label: s.label, at: barTime(track.grid, s.start) }));

/** The track as the person sees it: the source with the edit on top. */
export function withEdit(track: Track, edit: TrackEdit | undefined): Track {
  if (!edit) return track;
  const grid = edit.grid ? gridOf(track, edit.grid) : track.grid;
  const bars = edit.grid ? Math.max(1, Math.round(barAt(grid, barTime(track.grid, track.bars)))) : track.bars;
  const loud = edit.grid ? moveToGrid(track.loud, track.grid, grid, bars) : track.loud;
  const originals = edit.grid ? sectionsFrom(startsOf(track), grid, bars, loud, []).map((s, i) => ({ ...s, confidence: track.sections[i]?.confidence ?? null, nominal: track.sections[i]?.nominal ?? false })) : track.sections;
  const sections = edit.sections ? sectionsFrom(edit.sections, grid, bars, loud, originals) : originals;
  return { ...track, grid, bars, loud, sections };
}

/* Changes of sections. Each takes the track as the person sees it, and returns the starts for the new edit. */

/** Move the start of a section. It stays at least one bar away from its neighbours. The first section always starts at bar 0. */
export function moveSection(track: Track, index: number, bar: number): SectionStart[] {
  const starts = startsOf(track);
  const before = track.sections[index - 1];
  if (!before) return starts;
  const place = Math.max(before.start + 1, Math.min(track.sections[index].end - 1, Math.round(bar)));
  return starts.map((s, i) => (i === index ? { ...s, at: barTime(track.grid, place) } : s));
}

export const nameSection = (track: Track, index: number, label: Label): SectionStart[] => startsOf(track).map((s, i) => (i === index ? { ...s, label } : s));

/** A new section begins at `bar`. */
export function splitSection(track: Track, bar: number, label: Label): SectionStart[] {
  const at = barTime(track.grid, Math.round(bar));
  if (track.sections.some((s) => s.start === Math.round(bar))) return startsOf(track);
  return [...startsOf(track), { label, at }].sort((a, b) => a.at - b.at);
}

/** The section goes away. The section before it takes its bars. For the first section, the next one does. */
export function removeSection(track: Track, index: number): SectionStart[] {
  const starts = startsOf(track);
  if (starts.length < 2) return starts;
  const rest = starts.filter((_, i) => i !== index);
  return index === 0 ? [{ ...rest[0], at: starts[0].at }, ...rest.slice(1)] : rest;
}

/* Changes of the beat grid */

const asEdit = ({ bpm, period, firstDownbeat }: Grid): GridEdit => ({ source: 'person', bpm, period, firstDownbeat });

/** Bar 1 is this number of beats later. The beats stay where they are. */
export const shiftBeats = (grid: Grid, beats: number): GridEdit => ({ ...asEdit(grid), firstDownbeat: grid.firstDownbeat + beats * grid.period });
export const shiftSeconds = (grid: Grid, seconds: number): GridEdit => ({ ...asEdit(grid), firstDownbeat: grid.firstDownbeat + seconds });
export const withTempo = (grid: Grid, bpm: number): GridEdit => ({ ...asEdit(grid), bpm, period: 60 / bpm });

export interface GridDifference {
  /** BPM of the other grid minus this one. */
  tempo: number;
  /** How much later the beats of the other grid are, in milliseconds, in the middle of the track. */
  offset: number;
  /** How many beats later its bar 1 is, 0 to 3. Null when the tempo is different. */
  bar1: number | null;
  same: boolean;
}

const SAME_TEMPO = 0.05;
const SAME_PLACE = 20;

/** How another beat grid, such as the one of VirtualDJ, sits on this one. */
export function compareGrids(grid: Grid, other: Pick<Grid, 'bpm' | 'period' | 'firstDownbeat'>, duration: number): GridDifference {
  const tempo = other.bpm - grid.bpm;
  const middle = other.firstDownbeat + Math.round(duration / 2 / (other.period * 4)) * other.period * 4;
  const beats = (middle - grid.firstDownbeat) / grid.period;
  const offset = (beats - Math.round(beats)) * grid.period * 1000;
  const bar1 = Math.abs(tempo) < SAME_TEMPO ? ((Math.round(beats) % 4) + 4) % 4 : null;
  return { tempo, offset, bar1, same: bar1 === 0 && Math.abs(offset) < SAME_PLACE };
}
