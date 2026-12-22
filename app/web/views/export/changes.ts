import type { ExportPlan, ExportTargets, TrackChange } from '../../../core/types';

export type ChangeState = 'blocked' | 'ready' | 'current';

export const stateOf = (change: TrackChange): ChangeState => (change.blocked != null ? 'blocked' : change.upToDate ? 'current' : 'ready');

const ORDER: ChangeState[] = ['blocked', 'ready', 'current'];

/** Problems first, then the order of the set. `place` is the place in the set, from 1. */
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
  /** VirtualDJ is open, and the person wants to write to it. */
  waitsForVirtualDj: boolean;
}

export function summarize(plan: ExportPlan, targets: ExportTargets): Summary {
  const ready = plan.changes.filter((c) => stateOf(c) === 'ready');
  const count = (state: ChangeState) => plan.changes.filter((c) => stateOf(c) === state).length;
  return {
    ready: ready.length,
    blocked: count('blocked'),
    current: count('current'),
    files: ready.filter((c) => c.mp3.length).length,
    virtualDj: ready.some((c) => c.virtualDj.length),
    waitsForVirtualDj: plan.virtualDjOpen && (targets.cues || targets.list) && ready.length > 0,
  };
}

export const tracks = (n: number) => `${n} track${n === 1 ? '' : 's'}`;

/** One sentence about the plan. */
export function describePlan({ ready, blocked, current }: Summary): string {
  const parts = [ready && `${tracks(ready)} ready`, blocked && `${blocked} blocked`, current && `${current} up to date`].filter(Boolean);
  return parts.join(', ');
}

/** The question before a write names everything that changes. */
export function describeWrite({ files, virtualDj }: Summary): string {
  const places = [files && `${files} MP3 file${files === 1 ? '' : 's'}`, virtualDj && 'your VirtualDJ collection'].filter(Boolean);
  return `Musicky changes ${places.join(' and ')}. It makes a backup first, so you can undo this write.`;
}
