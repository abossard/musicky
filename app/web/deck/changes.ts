import { barTime } from '../../core/bars';
import { changeGrid, changeSections, tidy, withEdit, type GridEdit, type SectionStart, type TrackEdit } from '../../core/edits';
import type { Section, Track } from '../../core/types';
import { differenceOf } from '../wave/compare';
import type { Held } from './editing';

/* What a change in the deck makes of the edit of a track. Null: nothing is left of the edit, so the original is back. */

/** The sections of the source, in the bars of the beat grid that the person sees. */
const originalOf = (source: Track, edit: TrackEdit) => withEdit(source, edit.grid && { grid: edit.grid });

const sameSections = (a: Section[], b: Section[]) => a.length === b.length && a.every((s, i) => s.start === b[i].start && s.label === b[i].label);
const sameGrid = (a: Pick<GridEdit, 'period' | 'firstDownbeat'>, b: Pick<GridEdit, 'period' | 'firstDownbeat'>) => a.period === b.period && Math.abs(a.firstDownbeat - b.firstDownbeat) < 1e-6;

export function editSections(source: Track, edit: TrackEdit, sections: SectionStart[]): TrackEdit | null {
  const next = { ...edit, sections };
  return tidy(sameSections(withEdit(source, next).sections, originalOf(source, edit).sections) ? { grid: edit.grid } : next);
}

export const editGrid = (source: Track, edit: TrackEdit, grid: GridEdit): TrackEdit | null => tidy({ ...edit, grid: sameGrid(grid, source.grid) ? undefined : grid });

/**
 * The starts after one section is again as in the source. The bars that it has now, and the bars that it had there, get the names of the source.
 * So a start that moved goes back, a section that the person made goes away, and a section that joined it comes out again.
 */
export function originalSection(track: Track, source: Track, index: number): SectionStart[] {
  const { sections, source: before } = differenceOf(track, source);
  const now = track.sections[index];
  const change = sections[index];
  const old = before.find((s) => s.start === (change ? change.start : now.start));
  const from = Math.min(now.start, old?.start ?? now.start);
  const to = Math.max(now.end, old?.end ?? now.end);
  const nameAt = (list: Pick<Section, 'label' | 'start'>[], bar: number) => list.findLast((s) => s.start <= bar)?.label;

  const kept = track.sections.filter((s) => s.start < from || s.start >= to);
  const back = before.filter((s) => s.start >= from && s.start < to);
  const starts = new Map([...kept, ...back].map((s) => [s.start, s.label]));
  // The two ends of the bars that changed: a start is there only where the name changes, or where the source has one.
  for (const [seam, left, right] of [[from, nameAt(kept, from - 1), nameAt(before, from)], [to, nameAt(before, to - 1), nameAt(track.sections, to)]] as const) {
    if (seam >= track.bars || !right) continue;
    if (left !== right || before.some((s) => s.start === seam)) starts.set(seam, right);
    else starts.delete(seam);
  }
  return [...starts].sort(([a], [b]) => a - b).map(([bar, label]) => ({ label, at: barTime(track.grid, bar) }));
}

/** The edit after the person drops what they hold. */
export function editAfter(held: Held, track: Track, source: Track, edit: TrackEdit): TrackEdit | null {
  if (held.is === 'border') return editSections(source, edit, changeSections(track, { type: 'move', index: held.section, bar: held.bar }));
  if (held.is === 'beats') return editGrid(source, edit, changeGrid(track.grid, { seconds: held.seconds }));
  return tidy(edit);
}
