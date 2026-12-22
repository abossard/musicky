import { barAt, barTime, level } from './bars';
import type { Grid, Label, Lane, Section, Track, TrackDetail } from './types';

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

/** Some files start with a kick that is already on, so its beat is some milliseconds before the file. */
const BEFORE_FILE = 0.05;

/** The first bar 1 of the file. */
export function firstBar({ period, firstDownbeat }: Pick<Grid, 'period' | 'firstDownbeat'>): number {
  const bar = period * 4;
  return firstDownbeat - Math.floor((firstDownbeat + BEFORE_FILE) / bar) * bar;
}

/** Some tracks have bar 1 later in the file. An edit starts near the same bar 1, so the bars keep their numbers. */
function barNear(edit: GridEdit, source: Grid): number {
  const bar = edit.period * 4;
  const first = firstBar(edit);
  return first + Math.max(0, Math.ceil((source.firstDownbeat - first) / bar - 0.5)) * bar;
}

const gridOf = (track: Track, edit: GridEdit): Grid => ({ bpm: edit.bpm, period: edit.period, firstDownbeat: barNear(edit, track.grid), confidence: track.grid.confidence });

/** Values that belong to bars, moved to the bars of another grid. Each new bar takes the value of the old bar at its middle. */
export function moveToGrid<T>(values: ArrayLike<T>, from: Grid, to: Grid, bars: number): T[] {
  return Array.from({ length: bars }, (_, bar) => values[Math.max(0, Math.min(values.length - 1, Math.floor(barAt(from, barTime(to, bar + 0.5)))))]);
}

const moveLane = (lane: string, from: Grid, to: Grid, bars: number) => moveToGrid(lane, from, to, bars).join('');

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

const startsOf = (track: Track): SectionStart[] => track.sections.map((s) => ({ label: s.label, at: barTime(track.grid, s.start) }));

/** The track as the person sees it: the source with the edit on top. */
export function withEdit(track: Track, edit: TrackEdit | undefined): Track {
  if (!edit) return track;
  const grid = edit.grid ? gridOf(track, edit.grid) : track.grid;
  const bars = edit.grid ? Math.max(1, Math.round(barAt(grid, barTime(track.grid, track.bars)))) : track.bars;
  const move = (lane: string) => (edit.grid ? moveLane(lane, track.grid, grid, bars) : lane);
  const loud = move(track.loud);
  const originals = edit.grid ? sectionsFrom(startsOf(track), grid, bars, loud, []).map((s, i) => ({ ...s, confidence: track.sections[i]?.confidence ?? null, nominal: track.sections[i]?.nominal ?? false })) : track.sections;
  const sections = edit.sections ? sectionsFrom(edit.sections, grid, bars, loud, originals) : originals;
  const stems = Object.fromEntries((['vocal', 'instruments', 'bass', 'kick'] as const).flatMap((stem) => (track[stem] ? [[stem, move(track[stem])]] : [])));
  return { ...track, grid, bars, loud, ...stems, sections };
}

/** The detail comes from the source, so its bars are the bars of `from`. This is the same detail in the bars of the track that the person sees. */
export function withGrid(detail: TrackDetail, from: Grid, { grid, bars }: Track): TrackDetail {
  if (from === grid) return detail;
  const lanes = Object.fromEntries(Object.entries(detail.lanes).map(([name, lane]) => [name, moveLane(lane, from, grid, bars)])) as Record<Lane, string>;
  return { ...detail, lanes, events: detail.events.map((e) => ({ ...e, bar: Math.max(0, Math.round(barAt(grid, e.time))) })) };
}

export type SectionChange =
  /** Move the start of a section. It stays at least one bar away from its neighbours. The first section always starts at bar 0. */
  | { type: 'move'; index: number; bar: number }
  | { type: 'name'; index: number; label: Label }
  /** A new section begins at a bar. */
  | { type: 'split'; bar: number; label: Label }
  /** The section before takes the bars. For the first section, the next one does. */
  | { type: 'remove'; index: number };

/** The section starts for the new edit. `track` is the track as the person sees it. */
export function changeSections(track: Track, change: SectionChange): SectionStart[] {
  const { sections, grid } = track;
  const starts = startsOf(track);
  switch (change.type) {
    case 'move': {
      const { index } = change;
      if (!sections[index - 1]) return starts;
      const bar = Math.max(sections[index - 1].start + 1, Math.min(sections[index].end - 1, Math.round(change.bar)));
      return starts.map((s, i) => (i === index ? { ...s, at: barTime(grid, bar) } : s));
    }
    case 'name':
      return starts.map((s, i) => (i === change.index ? { ...s, label: change.label } : s));
    case 'split': {
      const bar = Math.round(change.bar);
      if (sections.some((s) => s.start === bar)) return starts;
      return [...starts, { label: change.label, at: barTime(grid, bar) }].sort((a, b) => a.at - b.at);
    }
    case 'remove': {
      if (starts.length < 2) return starts;
      const rest = starts.filter((_, i) => i !== change.index);
      return change.index === 0 ? [{ ...rest[0], at: starts[0].at }, ...rest.slice(1)] : rest;
    }
  }
}

/** Move bar 1 by whole beats, move all beats by seconds, or set the tempo. */
export type GridChange = { beats: number } | { seconds: number } | { bpm: number };

export function changeGrid(grid: Grid, change: GridChange): GridEdit {
  const { bpm, period, firstDownbeat } = grid;
  const same: GridEdit = { source: 'person', bpm, period, firstDownbeat };
  if ('beats' in change) return { ...same, firstDownbeat: firstDownbeat + change.beats * period };
  if ('seconds' in change) return { ...same, firstDownbeat: firstDownbeat + change.seconds };
  return { ...same, bpm: change.bpm, period: 60 / change.bpm };
}

export interface GridDifference {
  /** BPM of the other grid minus this one. */
  tempo: number;
  /** How much later the beats of the other grid are, in milliseconds, in the middle of the track. */
  offset: number;
  /** How many beats later its bar 1 is, 0 to 3. Null when the tempo is different. */
  bar1: number | null;
  /** The longest way from a bar 1 of the other grid to the nearest bar 1 of this one, in beats, 0 to 2. Half and double the tempo have the same bars, so the way is short. */
  apart: number;
  same: boolean;
}

const SAME_TEMPO = 0.05;
const SAME_PLACE = 20;

type Beats = Omit<Grid, 'confidence'>;

/** Half and double tempo are the same music, counted in a different way. */
const sameCount = (ratio: number) => [2, 0.5].find((factor) => Math.abs(ratio / factor - 1) < 0.01) ?? 1;

/** With a different tempo, the bars go apart by the same time with each beat. So the longest way is at the start or at the end. */
function barsApart(grid: Grid, other: Beats, duration: number): number {
  const count = sameCount(other.period / grid.period);
  const bar = 4 * Math.min(1, count);
  const start = (firstBar(other) - grid.firstDownbeat) / grid.period;
  const nearest = start - Math.round(start / bar) * bar;
  const drift = duration * (1 / grid.period - count / other.period);
  return Math.min(bar / 2, Math.max(Math.abs(nearest), Math.abs(nearest + drift)));
}

/** How another beat grid, such as the one of VirtualDJ, sits on this one. */
export function compareGrids(grid: Grid, other: Beats, duration: number): GridDifference {
  const tempo = other.bpm - grid.bpm;
  const middle = other.firstDownbeat + Math.round(duration / 2 / (other.period * 4)) * other.period * 4;
  const beats = (middle - grid.firstDownbeat) / grid.period;
  const offset = (beats - Math.round(beats)) * grid.period * 1000;
  const bar1 = Math.abs(tempo) < SAME_TEMPO ? ((Math.round(beats) % 4) + 4) % 4 : null;
  return { tempo, offset, bar1, apart: barsApart(grid, other, duration), same: bar1 === 0 && Math.abs(offset) < SAME_PLACE };
}

/** The tracks where VirtualDJ has a different beat grid, the strongest difference first. */
export function otherGrids(tracks: Track[]): { track: Track; difference: GridDifference }[] {
  return tracks
    .flatMap((track) => (track.virtualDjGrid ? [{ track, difference: compareGrids(track.grid, track.virtualDjGrid, track.duration) }] : []))
    .filter(({ difference }) => !difference.same)
    .sort((a, b) => b.difference.apart - a.difference.apart);
}
