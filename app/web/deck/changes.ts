import { barAt, barTime } from '../../core/bars';
import { ANALYSIS, changeGrid, changeSections, cutOut, OWN, putOver, saysOf, tidy, withEdit, type GridEdit, type Part, type SectionChange, type TrackEdit } from '../../core/edits';
import type { Grid, Track } from '../../core/types';
import { differenceOf } from '../wave/compare';
import type { Held } from './editing';
import { sameBeats } from './grids';

/* What a change in the deck makes of the corrections of the person in Musicky. */

/** A track with its sources, as the deck knows it. */
export interface Sources {
  /** The track as the person sees it. */
  track: Track;
  /** Without the corrections. */
  source: Track;
  edit: TrackEdit;
  order: string[];
}

export interface Corrected {
  /** Null: nothing is left of the corrections. */
  edit: TrackEdit | null;
  order: string[];
}

/** Does a different source count more than Musicky, and does it say something about this song? */
const isBelow = ({ source, order }: Sources) => order.slice(0, order.indexOf(OWN)).some((name) => name === ANALYSIS || saysOf(source, undefined, name));

/**
 * A correction always goes into the track of Musicky, and the person must see it. So when a different source counts more in this song,
 * Musicky first takes over what the person sees, and then it counts first here.
 */
function own(sources: Sources): Sources {
  if (!isBelow(sources)) return sources;
  const { track, order } = sources;
  const { grid } = track;
  const sections = track.sections.flatMap((s, index) => (s.by ? changeSections(track, { type: 'confirm', index }) : []));
  return { ...sources, order: [OWN, ...order.filter((name) => name !== OWN)], edit: { ...(grid.by && { grid: { source: 'person', bpm: grid.bpm, period: grid.period, firstDownbeat: grid.firstDownbeat } }), sections } };
}

export function correctSections(sources: Sources, change: SectionChange): Corrected {
  const parts = changeSections(sources.track, change);
  if (!parts.length) return sources;
  const { edit, order } = own(sources);
  return { edit: tidy({ ...edit, sections: putOver(edit.sections, parts) }), order };
}

export function correctGrid(sources: Sources, grid: GridEdit): Corrected {
  const { source, edit, order } = own(sources);
  const without = withEdit(source, { ...edit, grid: undefined }, order).grid;
  const next = { ...edit, grid: sameBeats(grid, without) ? undefined : grid };
  const [before, after] = [sources.track.grid, withEdit(source, next, order).grid];
  return { edit: tidy({ ...next, sections: edit.sections?.map((part) => onBarsOf(part, before, after)) }), order };
}

/**
 * Musicky says nothing any more about one section: about the bars that it has now, and the bars that it had in the analysis.
 * A part beside it with the same name as the analysis there goes on to the border of the analysis, so no old border stays.
 */
export function withoutSection({ track, source, edit, order }: Sources, index: number): Corrected {
  const { sections, source: before } = differenceOf(track, source);
  const [now, change] = [track.sections[index], sections[index]];
  const old = before.find((s) => s.start === (change ? change.start : now.start));
  const at = (bar: number) => barTime(track.grid, bar);
  const [from, to] = [Math.min(now.start, old?.start ?? now.start), Math.max(now.end, old?.end ?? now.end)];
  const near = (a: number, b: number) => Math.abs(a - b) < track.grid.period;
  const nameAt = (bar: number, label: string) => before.find((s) => s.start < bar && bar < s.end && s.label === label);
  const stretched = (part: Part): Part => {
    const [left, right] = [near(part.end, at(from)) && nameAt(from, part.label), near(part.start, at(to)) && nameAt(to, part.label)];
    return { ...part, ...(left && { end: at(left.end) }), ...(right && { start: at(right.start) }) };
  };
  const rest = cutOut(edit.sections, from ? at(from) : 0, to >= track.bars ? Infinity : at(to));
  return { edit: tidy({ ...edit, sections: rest.map(stretched) }), order };
}

/** The track of a different source goes over the one of Musicky. */
export function copyOf({ source, edit, order }: Sources, name: string): Corrected {
  const { grid, sections } = saysOf(source, undefined, name) ?? {};
  return { edit: tidy({ grid: grid ?? edit.grid, sections: putOver(edit.sections, sections) }), order };
}

/** The borders of a correction keep their bars when the person corrects the beat grid. Half or double the tempo counts the bars in a different way, so there they keep their time. */
function onBarsOf(part: Part, before: Grid, after: Grid): Part {
  if (Math.abs(after.period / before.period - 1) > 0.01) return part;
  const move = (at: number) => (at ? barTime(after, barAt(before, at)) : 0);
  return { ...part, start: move(part.start), end: move(part.end) };
}

/** After the person drops what they hold. */
export function correctedBy(held: Held, sources: Sources): Corrected {
  if (held.is === 'border') return correctSections(sources, { type: 'move', index: held.section, bar: held.bar });
  if (held.is === 'beats') return correctGrid(sources, changeGrid(sources.track.grid, { seconds: held.seconds }));
  return { edit: tidy(sources.edit), order: sources.order };
}
