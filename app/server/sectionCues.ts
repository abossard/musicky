import { barTime } from '../core/bars';
import { COLOR, type Grid, type Label, type Section } from '../core/types';
import type { Cue } from './virtualdjXml';

/** The pads of a DJ controller show eight cues at a time. */
const PADS = 8;
const IMPORTANCE: Label[] = ['drop', 'breakdown', 'buildup', 'outro', 'intro'];

/** One cue for each section start. A track with many sections gets the most useful ones, as many as there are pads. */
export function sectionCues(grid: Grid, sections: Section[]): Cue[] {
  const counts = new Map<Label, number>();
  const cues = sections.map(({ label, start }) => {
    const count = (counts.get(label) ?? 0) + 1;
    counts.set(label, count);
    const word = label[0].toUpperCase() + label.slice(1);
    const name = label === 'intro' || label === 'outro' ? word : `${word} ${count}`;
    return { label, name, time: Math.max(0, barTime(grid, start)), color: parseInt(COLOR[label].slice(1), 16) };
  });
  const chosen = new Set(cues.toSorted((a, b) => IMPORTANCE.indexOf(a.label) - IMPORTANCE.indexOf(b.label)).slice(0, PADS));
  return cues.filter((c) => chosen.has(c)).map(({ name, time, color }) => ({ name, time, color }));
}
