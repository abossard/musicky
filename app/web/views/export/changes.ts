import { count } from '../../../core/session';
import type { ExportPlan, ExportTargets, TrackChange } from '../../../core/types';

export type ChangeState = 'blocked' | 'ready' | 'current';

export const stateOf = (change: TrackChange): ChangeState => (change.blocked != null ? 'blocked' : change.upToDate ? 'current' : 'ready');

const ORDER: ChangeState[] = ['blocked', 'ready', 'current'];

/** Problems first, then the order of the songs. `place` is the place among these songs, from 1. */
export const inReadingOrder = (changes: TrackChange[]) =>
  changes.map((change, i) => ({ change, state: stateOf(change), place: i + 1 })).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || a.place - b.place);

export interface Summary {
  ready: number;
  blocked: number;
  current: number;
  /** MP3 files that the write changes. */
  files: number;
  /** The write changes the VirtualDJ collection. */
  virtualDj: boolean;
  hasVirtualDj: boolean;
  /** VirtualDJ is open, and the person wants to write to it. */
  waitsForVirtualDj: boolean;
}

export function summarize(plan: ExportPlan, targets: ExportTargets): Summary {
  const all = [...plan.changes, ...plan.outside];
  const ready = all.filter((c) => stateOf(c) === 'ready');
  const howMany = (state: ChangeState) => all.filter((c) => stateOf(c) === state).length;
  return {
    ready: ready.length,
    blocked: howMany('blocked'),
    current: howMany('current'),
    files: ready.filter((c) => c.mp3.length).length,
    virtualDj: ready.some((c) => c.virtualDj.length),
    hasVirtualDj: plan.virtualDj !== 'absent',
    waitsForVirtualDj: plan.virtualDj === 'open' && (targets.cues || targets.list || targets.grids === true) && ready.length > 0,
  };
}

/** One sentence about the plan. */
export function describePlan({ ready, blocked, current }: Summary): string {
  const parts = [ready && `${count(ready, 'track')} ready`, blocked && `${blocked} blocked`, current && `${current} up to date`].filter(Boolean);
  return parts.join(', ');
}

/** The question before a write names everything that changes. */
export function describeWrite({ files, virtualDj }: Summary): string {
  const places = [files && count(files, 'MP3 file'), virtualDj && 'your VirtualDJ collection'].filter(Boolean);
  return `Musicky changes ${places.join(' and ')}. It makes a backup first, so you can undo this write.`;
}
