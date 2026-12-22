import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { barAt, barTime } from '../core/bars';
import { moveToGrid, tidy, type TrackEdit } from '../core/edits';
import type { Link } from '../core/graph';
import type { Grid, HiddenTag, Section, Track } from '../core/types';

/* The form of the hidden tag. The knowledge of Musicky and of the person travels in it with the file. */

/** Version 1 did not say where a value comes from, and it had no links. */
type FirstTag = Omit<HiddenTag, 'musicky' | 'from' | 'links'> & { musicky: 1 };

/** The parts of final/<id>.json that the hidden tag needs and the library does not keep. */
export interface FinalAnalysis {
  analyzer?: string;
  grid: { period: number; first_downbeat: number };
  events: { kind: string; bar: number; time: number }[];
  bars: { energy: number[]; ramp: number[] };
}

export interface Knowledge {
  /** The track as the person sees it. All bars in the tag are bars of its beat grid. */
  track: Track;
  edit: TrackEdit | undefined;
  final: FinalAnalysis;
  /** From this track to other ones. */
  links: Link[];
  phase: string;
  /** Name of the sound group. */
  group: string | null;
}

export function makeHiddenTag({ track, edit, final, links, phase, group }: Knowledge, written: string): HiddenTag {
  const { grid, bars } = track;
  const from: Grid = { ...grid, period: final.grid.period, firstDownbeat: final.grid.first_downbeat };
  const isMoved = from.period !== grid.period || from.firstDownbeat !== grid.firstDownbeat;
  const move = (values: number[]) => (isMoved ? moveToGrid(values, from, grid, bars) : values);
  return {
    musicky: 2,
    id: track.id,
    analyzer: final.analyzer ?? null,
    written,
    from: { grid: edit?.grid?.source ?? 'analysis', sections: edit?.sections ? 'person' : 'analysis' },
    grid,
    key: track.key,
    energy: track.energy,
    sections: track.sections.map(({ label, start, end, energy, confidence, nominal }): Section => ({ label, start, end, energy, confidence, nominal })),
    events: final.events.map(({ kind, bar, time }) => ({ kind, bar: isMoved ? Math.max(0, Math.round(barAt(grid, time))) : bar, time })),
    bars: { energy: move(final.bars.energy), ramp: move(final.bars.ramp) },
    phase: phase || null,
    group,
    tags: track.tags.filter((t) => t !== phase),
    links: links.map(({ to, out, in: start, rating, note }) => ({ to, out, in: start, rating, note })).sort((a, b) => (a.to < b.to ? -1 : 1)),
  };
}

export const packHiddenTag = (tag: HiddenTag) => gzipSync(JSON.stringify(tag), { level: 9 });

/** Null when the data is damaged, or when a newer Musicky wrote it. */
export function unpackHiddenTag(data: Buffer): HiddenTag | null {
  try {
    const tag = JSON.parse(gunzipSync(data).toString()) as HiddenTag | FirstTag;
    if (tag.musicky === 1) return { ...tag, musicky: 2, from: { grid: 'analysis', sections: 'analysis' }, links: [] };
    return tag.musicky === 2 ? tag : null;
  } catch {
    return null;
  }
}

/** The time of the write does not count. */
export const sameKnowledge = (a: HiddenTag, b: HiddenTag | null) => b != null && isDeepStrictEqual({ ...a, written: '' }, { ...b, written: '' });

/** What the person decided about this track, as a different library can use it. */
export function decisionsIn({ from, grid, sections, links }: HiddenTag, id: string): { edit: TrackEdit | null; links: Link[] } {
  const { bpm, period, firstDownbeat } = grid;
  const edit = tidy({
    ...(from.grid !== 'analysis' && { grid: { source: from.grid, bpm, period, firstDownbeat } }),
    ...(from.sections === 'person' && { sections: sections.map(({ label, start }) => ({ label, at: barTime(grid, start) })) }),
  });
  return { edit, links: links.map((link) => ({ from: id, ...link })) };
}
