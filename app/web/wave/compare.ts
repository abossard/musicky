import { barAt, barTime } from '../../core/bars';
import type { Label, Section, Track } from '../../core/types';

/** What the person changed about one section. */
export interface SectionDifference {
  /** The bar where the source starts it. Null: the source has no such section. */
  start: number | null;
  /** The name in the source, when it is different. */
  label: Label | null;
}

export interface Difference {
  /** One entry for each section of the track. Null: it is as in the source. */
  sections: (SectionDifference | null)[];
  /** Starts in the source that the track does not have. */
  gone: number[];
  /** The sections of the source, in the bars of the track. */
  source: Pick<Section, 'label' | 'start' | 'end'>[];
}

/** The sections of a track against the source of the same track. The bars of the source can be different bars, because the person can change the beat grid. */
export function differenceOf(track: Track, source: Track): Difference {
  const toBar = (bar: number) => Math.max(0, Math.min(track.bars, Math.round(barAt(track.grid, barTime(source.grid, bar)))));
  const before = source.grid === track.grid ? source.sections : source.sections.map((s) => ({ label: s.label, start: s.start && toBar(s.start), end: toBar(s.end) }));
  const free = new Set(before);
  const matches = track.sections.map((s) => {
    const same = before.find((o) => o.start === s.start);
    if (same) free.delete(same);
    return same;
  });
  // A section without a match can be one that moved: the nearest one with its name, between the same neighbours.
  track.sections.forEach((s, i) => {
    if (matches[i]) return;
    const least = matches.slice(0, i).findLast(Boolean)?.start ?? -1;
    const most = matches.slice(i + 1).find(Boolean)?.start ?? Infinity;
    const near = [...free].filter((o) => o.label === s.label && o.start > least && o.start < most);
    const nearest = near.sort((a, b) => Math.abs(a.start - s.start) - Math.abs(b.start - s.start))[0];
    if (nearest) free.delete((matches[i] = nearest));
  });
  return {
    sections: track.sections.map((s, i) => {
      const old = matches[i];
      if (!old) return { start: null, label: null };
      return old.start === s.start && old.label === s.label ? null : { start: old.start, label: old.label === s.label ? null : old.label };
    }),
    gone: [...free].map((o) => o.start),
    source: before,
  };
}
