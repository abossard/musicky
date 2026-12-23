import type { ExportPlan, ExportTargets, TrackChange } from '../../../core/types';
import { listOf, m } from '../../words';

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
  /** MP3 files that the export changes. */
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
  const parts = [ready && m.export_plan_ready({ count: ready }), blocked && m.export_plan_blocked({ count: blocked }), current && m.export_plan_current({ count: current })];
  return listOf(parts.filter((part) => typeof part === 'string'));
}

/** The question before a write names everything that changes. */
export function describeWrite({ files, virtualDj }: Summary): string {
  const places = [files && m.export_mp3_files({ count: files }), virtualDj && m.export_virtualdj_collection()];
  return m.export_confirm_text({ places: listOf(places.filter((place) => typeof place === 'string')) });
}
