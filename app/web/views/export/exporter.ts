import { useEffect, useSyncExternalStore } from 'react';
import type { ExportPlan, ExportRun } from '../../../core/types';
import { api } from '../../api';
import { attempt, notify } from '../../notice';
import { getState, useStore } from '../../store';

interface Exporting {
  /** The session that the plan and the runs belong to. */
  session: number | null;
  plan: ExportPlan | null;
  runs: ExportRun[];
  /** The plan does not contain the newest changes yet. */
  stale: boolean;
  /** Why there is no new plan. */
  problem: string | null;
  busy: 'write' | 'undo' | null;
  /** The run that ended last while the app is open. */
  last: ExportRun | null;
}

const EMPTY: Exporting = { session: null, plan: null, runs: [], stale: true, problem: null, busy: null, last: null };

/* The state lives here and not in the view: a write goes on when the person looks at a different step. */
let state = EMPTY;
const listeners = new Set<() => void>();
const set = (change: Partial<Exporting>) => {
  state = { ...state, ...change };
  listeners.forEach((f) => f());
};
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

let request = 0;

/** Load the plan and the history. The old plan stays on the screen until the new one is here. */
export async function check() {
  const { id } = getState().session;
  const mine = ++request;
  try {
    const [plan, runs] = await Promise.all([api.exportPlan(id), api.exportRuns()]);
    if (mine === request) set({ session: id, plan, runs, stale: false, problem: null });
  } catch (error) {
    if (mine === request) set({ stale: false, problem: error instanceof Error ? error.message : String(error) });
  }
}

export async function write() {
  set({ busy: 'write', last: null });
  const run = await attempt(() => api.runExport(getState().session.id));
  set({ busy: null, last: run ?? null, stale: true });
  await check();
}

export async function undoWrite(run: number) {
  set({ busy: 'undo', last: null });
  const undone = await attempt(() => api.undoExport(run));
  if (undone?.failed.length) notify('Some files did not go back. The history shows why.', true);
  else if (undone) notify('Musicky put the old files back.');
  set({ busy: null, stale: true });
  await check();
}

const PAUSE = 300;

/** The plan for the present session. It loads again a moment after the last change. */
export function useExporter(): Exporting {
  const session = useStore((s) => s.session);
  const person = useStore((s) => s.person);
  const version = useStore((s) => s.library.version);
  useEffect(() => {
    if (state.session !== session.id) set({ ...EMPTY, busy: state.busy });
    else set({ stale: true });
    const timer = setTimeout(check, state.plan ? PAUSE : 0);
    return () => clearTimeout(timer);
  }, [session.id, session.state, session.step, person, version]);
  return useSyncExternalStore(subscribe, () => state);
}
