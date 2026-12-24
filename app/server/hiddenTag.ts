import { isDeepStrictEqual } from 'node:util';
import { gunzipSync, gzipSync } from 'node:zlib';
import { barTime, nearestBar } from '../core/bars';
import { moveToGrid, OWN, tidy, VIRTUALDJ_GRID, type TrackEdit } from '../core/edits';
import type { Link } from '../core/graph';
import type { HiddenTag, Section, Track, TrackDetail } from '../core/types';

/* The form of the hidden tag. The knowledge of Musicky and of the person travels in it with the file. */

/** Version 1 did not say where a value comes from, and it had no links. Version 2 said it for all sections together. */
type OlderTag = (Omit<HiddenTag, 'musicky' | 'from' | 'links'> & { musicky: 1 }) | (Omit<HiddenTag, 'musicky'> & { musicky: 2 });

/** The parts of final/<id>.json that the hidden tag needs and the library does not keep. */
export interface FinalAnalysis {
  analyzer?: string;
  bars: { energy: number[]; ramp: number[] };
}

export interface Knowledge {
  /** The track of the library, without the layer of the person. The bars of `final` and `events` are the bars of its beat grid. */
  source: Track;
  final: FinalAnalysis;
  events: TrackDetail['events'];
  /** The track as the person sees it. All bars in the tag are bars of its beat grid. */
  track: Track;
  edit: TrackEdit | undefined;
  /** From this track to other ones. */
  links: Link[];
  phase: string;
}

export function makeHiddenTag({ source, final, events, track, edit, links, phase }: Knowledge, written: string): HiddenTag {
  const { grid, bars } = track;
  const isMoved = grid.by != null;
  const gridFrom = grid.by === OWN ? edit!.grid!.source : grid.by === VIRTUALDJ_GRID ? 'virtualdj' : grid.by ? 'person' : 'analysis';
  const move = (values: number[]) => (isMoved ? moveToGrid(values, source.grid, grid, bars) : values);
  return {
    musicky: 3,
    id: track.id,
    analyzer: final.analyzer ?? null,
    written,
    ...(source.sound && { sound: source.sound }),
    from: { grid: gridFrom, sections: track.sections.some((s) => s.by) ? 'person' : 'analysis' },
    grid,
    key: track.key,
    energy: track.energy,
    sections: track.sections.map(({ label, start, end, energy, confidence, nominal, by }): Section => ({ label, start, end, energy, confidence, nominal, ...(by && { by }) })),
    events: events.map(({ kind, bar, time }) => ({ kind, bar: isMoved ? Math.max(0, nearestBar(grid, time)) : bar, time })),
    bars: { energy: move(final.bars.energy), ramp: move(final.bars.ramp) },
    phase: phase || null,
    tags: track.tags,
    links: links.map(({ to, out, in: start, rating, note }) => ({ to, out, in: start, rating, note })).sort((a, b) => (a.to < b.to ? -1 : 1)),
  };
}

export const packHiddenTag = (tag: HiddenTag) => gzipSync(JSON.stringify(tag), { level: 9 });

/** Null when the data is damaged, or when a newer Musicky wrote it. */
export function unpackHiddenTag(data: Buffer): HiddenTag | null {
  try {
    const tag = JSON.parse(gunzipSync(data).toString()) as (HiddenTag | OlderTag) & { group?: unknown };
    delete tag.group;
    if (tag.musicky === 1) return { ...tag, musicky: 3, from: { grid: 'analysis', sections: 'analysis' }, links: [] };
    if (tag.musicky === 2) return { ...tag, musicky: 3, sections: tag.from.sections === 'person' ? tag.sections.map((s) => ({ ...s, by: OWN })) : tag.sections };
    return tag.musicky === 3 ? tag : null;
  } catch {
    return null;
  }
}

/** The time of the write and the sound are not knowledge. */
export const sameKnowledge = (a: HiddenTag, b: HiddenTag | null) => b != null && isDeepStrictEqual({ ...a, written: '', sound: '' }, { ...b, written: '', sound: '' });

/** What the person decided about this track, as a different library can use it. */
export function decisionsIn({ from, grid, sections, links }: HiddenTag, id: string): { edit: TrackEdit | null; links: Link[] } {
  const { bpm, period, firstDownbeat } = grid;
  const edit = tidy({
    ...(from.grid !== 'analysis' && { grid: { source: from.grid, bpm, period, firstDownbeat } }),
    sections: sections.filter((s) => s.by).map(({ label, start, end }) => ({ label, start: start ? barTime(grid, start) : 0, end: barTime(grid, end) })),
  });
  return { edit, links: links.map((link) => ({ from: id, ...link })) };
}
