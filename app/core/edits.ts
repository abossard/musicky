import { barAt, barTime, level, nearestBar } from './bars';
import { said, type Said as Text } from './said';
import type { Grid, Label, Lane, Section, Track, TrackDetail } from './types';

/**
 * Non-destructive editing. The analysis, the MP3 file, VirtualDJ and the corrections of other programs are sources: Musicky never changes them here.
 * An edit is what the person corrected in Musicky. `withEdit` shows the track with all sources in the order that the person wants.
 */
export interface TrackEdit {
  grid?: GridEdit;
  /** The parts of the song that the person changed or confirmed, in order. They do not overlap. For all other parts, the edit says nothing. */
  sections?: Part[];
}

export interface GridEdit {
  source: 'virtualdj' | 'person';
  bpm: number;
  /** Seconds between two beats. */
  period: number;
  /** The time of a beat that is a bar 1. */
  firstDownbeat: number;
}

/** "From here to here is a drop", in seconds. Seconds stay true when the beat grid changes. */
export interface Part {
  start: number;
  end: number;
  label: Label;
}

/** The same edit without empty parts, or null when nothing is left. */
export function tidy(edit: TrackEdit): TrackEdit | null {
  const { grid, sections } = edit;
  return grid || sections?.length ? { ...(grid && { grid }), ...(sections?.length && { sections }) } : null;
}

/* The order of the sources */

/** The name of a source. All other names are programs with their own corrections, such as "bossylights". */
export const OWN = 'musicky';
export const ANALYSIS = 'analysis';
export const VIRTUALDJ_GRID = 'virtualdj';

/** The name for the person. All but the analysis are names of programs. */
export const sourceName = (name: string): Text | string =>
  name === ANALYSIS ? said('core_source_analysis') : ({ [OWN]: 'Musicky', [VIRTUALDJ_GRID]: 'VirtualDJ' }[name] ?? name[0].toUpperCase() + name.slice(1));

/** The sources of a song, the first one counts most. `wanted` is what the person decided. The own corrections are first at the start, then the other programs. */
export function orderOf({ others = {} }: Pick<Track, 'others'>, wanted: string[] = [OWN, ANALYSIS, VIRTUALDJ_GRID]): string[] {
  const order = wanted.filter((name) => name in others || [OWN, ANALYSIS, VIRTUALDJ_GRID].includes(name));
  if (!order.includes(ANALYSIS)) order.push(ANALYSIS);
  const late = Object.keys(others).filter((name) => !order.includes(name)).sort();
  order.splice(order.indexOf(ANALYSIS), 0, ...late);
  return order;
}

/** What a source says about a song. The analysis is not here, because it says something about each place. */
export function saysOf(track: Track, edit: TrackEdit | undefined, name: string): TrackEdit | undefined {
  if (name === OWN) return edit;
  if (name === VIRTUALDJ_GRID) return track.virtualDjGrid && { grid: { source: 'virtualdj', ...track.virtualDjGrid } };
  return track.others?.[name];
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

/** The bars of a part. A part that is shorter than half a bar can have none. */
const barsOf = ({ start, end }: Part, grid: Grid, bars: number) =>
  [start, end].map((at) => Math.max(0, Math.min(bars, nearestBar(grid, at)))) as [number, number];

/** One name for some bars, and who says it. */
interface Said {
  label: Label;
  by?: string;
  /** The section of the analysis. */
  original?: Section;
}

/** For each bar, the last one in `layers` that says something counts. Bars next to each other with the same piece are one section. */
function sectionsFrom(layers: { said: Said; from: number; to: number }[], bars: number, loud: string): Section[] {
  const pieces: (Said | undefined)[] = Array.from({ length: bars });
  for (const { said, from, to } of layers) pieces.fill(said, from, to);
  const found: { said: Said; start: number; end: number }[] = [];
  pieces.forEach((said, bar) => {
    if (!said) return;
    const last = found.at(-1);
    if (last?.said === said && last.end === bar) last.end++;
    else found.push({ said, start: bar, end: bar + 1 });
  });
  const loudest = Math.max(...found.map(({ start, end }) => mean(loud, start, end)), 0.01);
  return found.map(({ said: { label, by, original }, start, end }) => {
    const energy = Math.max(1, Math.round((mean(loud, start, end) / loudest) * 10));
    // Where a correction decided the start, there is no doubt that a number could show.
    const same = original && pieces[start - 1] !== original && original.start === start;
    return { label, start, end, energy, confidence: same ? original.confidence : null, nominal: same ? original.nominal : false, ...(by && { by }) };
  });
}

/** The track as the person sees it. For each place, the first source in the order that says something there counts. Without corrections, it is the same object. */
export function withEdit(track: Track, edit: TrackEdit | undefined, order = orderOf(track)): Track {
  const above = order.slice(0, order.indexOf(ANALYSIS)).flatMap((by) => {
    const says = saysOf(track, edit, by);
    return says ? [{ by, ...says }] : [];
  });
  const decided = above.find((source) => source.grid);
  const corrections = above.filter((source) => source.sections?.length);
  if (!decided && !corrections.length) return track;

  const grid = decided ? { ...gridOf(track, decided.grid!), by: decided.by } : track.grid;
  const bars = decided ? Math.max(1, nearestBar(grid, barTime(track.grid, track.bars))) : track.bars;
  const move = (lane: string) => (decided ? moveLane(lane, track.grid, grid, bars) : lane);
  const loud = move(track.loud);
  const toBar = (bar: number) => (decided ? Math.max(0, Math.min(bars, nearestBar(grid, barTime(track.grid, bar)))) : bar);
  const originals = track.sections.map((section, i) => {
    const [from, to] = [i ? toBar(section.start) : section.start && toBar(section.start), i === track.sections.length - 1 && section.end === track.bars ? bars : toBar(section.end)];
    return { said: { label: section.label, original: { ...section, start: from } }, from, to };
  });
  const parts = corrections.toReversed().flatMap(({ by, sections }) =>
    sections!.map((part) => {
      const [from, to] = barsOf(part, grid, bars);
      return { said: { label: part.label, by }, from, to };
    }),
  );
  const stems = Object.fromEntries((['vocal', 'instruments', 'bass', 'kick'] as const).flatMap((stem) => (track[stem] ? [[stem, move(track[stem])]] : [])));
  return { ...track, grid, bars, loud, ...stems, sections: sectionsFrom([...originals, ...parts], bars, loud) };
}

/** The track with only the analysis, in the bars of the beat grid that the person sees. */
export const analysisOn = (grid: Grid, source: Track): Track => (grid.by ? withEdit(source, { grid: { source: 'person', ...grid } }, [OWN, ANALYSIS]) : source);

export const sameSections = (a: Section[], b: Section[]) => a.length === b.length && a.every((s, i) => s.start === b[i].start && s.label === b[i].label);

/** Did this source change something, against the analysis? A yes to the analysis is no change. */
export function changedBy(name: string, track: Track, source: Track): { grid: boolean; sections: boolean } {
  const before = analysisOn(track.grid, source).sections;
  return {
    grid: track.grid.by === name && (track.grid.period !== source.grid.period || track.grid.firstDownbeat !== source.grid.firstDownbeat),
    sections: track.sections.some((s) => s.by === name && !before.some((o) => o.start === s.start && o.label === s.label)),
  };
}

/** How many sections the person changed or confirmed. A song is checked when these are all. */
export const checkedIn = ({ sections }: Pick<Track, 'sections'>) => sections.filter((s) => s.by).length;

/** The detail comes from the source, so its bars are the bars of `from`. This is the same detail in the bars of the track that the person sees. */
export function withGrid(detail: TrackDetail, from: Grid, { grid, bars }: Track): TrackDetail {
  if (from === grid) return detail;
  const lanes = Object.fromEntries(Object.entries(detail.lanes).map(([name, lane]) => [name, moveLane(lane, from, grid, bars)])) as Record<Lane, string>;
  return { ...detail, lanes, events: detail.events.map((e) => ({ ...e, bar: Math.max(0, nearestBar(grid, e.time)) })) };
}

export type SectionChange =
  /** Move the start of a section. It stays at least one bar away from its neighbours. The first section always starts at bar 0. */
  | { type: 'move'; index: number; bar: number }
  | { type: 'name'; index: number; label: Label }
  /** A new section begins at a bar. */
  | { type: 'split'; bar: number; label: Label }
  /** The section before takes the bars. For the first section, the next one does. */
  | { type: 'remove'; index: number }
  /** The section is right as the person sees it. Without an index: all sections are right. */
  | { type: 'confirm'; index?: number };

/** What the person says with this change: the full sections that it touches, as they are after it. `track` is the track as the person sees it. */
export function changeSections(track: Track, change: SectionChange): Part[] {
  const { sections, grid, bars, duration } = track;
  const at = (bar: number) => (bar <= 0 ? 0 : bar >= bars ? Math.max(duration, barTime(grid, bars)) : barTime(grid, bar));
  const part = (label: Label, start: number, end: number): Part => ({ start: at(start), end: at(end), label });
  const [now, before] = 'index' in change ? [sections[change.index!], sections[change.index! - 1]] : [];
  switch (change.type) {
    case 'move': {
      if (!now || !before) return [];
      const bar = Math.max(before.start + 1, Math.min(now.end - 1, Math.round(change.bar)));
      return bar === now.start ? [] : [part(before.label, before.start, bar), part(now.label, bar, now.end)];
    }
    case 'name':
      return !now || now.label === change.label ? [] : [part(change.label, now.start, now.end)];
    case 'split': {
      const bar = Math.round(change.bar);
      const into = sections.find((s) => s.start < bar && bar < s.end);
      return into ? [part(into.label, into.start, bar), part(change.label, bar, into.end)] : [];
    }
    case 'remove': {
      const [first, second] = before ? [before, now] : [now, sections[1]];
      return first && second ? [part((before ?? second).label, first.start, second.end)] : [];
    }
    case 'confirm':
      return (now ? [now] : sections).map((s) => part(s.label, s.start, s.end));
  }
}

/** A rest that is shorter than this, in seconds, says nothing. */
const SLIVER = 0.5;

/** The parts without this range. A part that goes over an end of the range keeps its other side. */
export const cutOut = (parts: Part[] = [], from: number, to: number): Part[] =>
  parts.flatMap((part) => [{ ...part, end: Math.min(part.end, from) }, { ...part, start: Math.max(part.start, to) }]).filter(({ start, end }) => end - start > SLIVER);

/** The parts with new ones on top. */
export const putOver = (parts: Part[] = [], added: Part[] = []): Part[] =>
  added.reduce((all, part) => [...cutOut(all, part.start, part.end), part], parts).sort((a, b) => a.start - b.start);

/** Move bar 1 by whole beats, move all beats by seconds, or set the tempo. */
export type GridChange = { beats: number } | { seconds: number } | { bpm: number };

export function changeGrid(grid: Grid, change: GridChange): GridEdit {
  const { bpm, period, firstDownbeat } = grid;
  const same: GridEdit = { source: 'person', bpm, period, firstDownbeat };
  if ('beats' in change) return { ...same, firstDownbeat: firstDownbeat + change.beats * period };
  if ('seconds' in change) return { ...same, firstDownbeat: firstDownbeat + change.seconds };
  return { ...same, bpm: change.bpm, period: 60 / change.bpm };
}
