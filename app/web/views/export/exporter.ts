import { useEffect, useSyncExternalStore } from 'react';
import type { ExportRun } from '../../../core/types';
import { api } from '../../api';
import { attempt, notify } from '../../notice';
import { getState, useStore } from '../../store';
import { m } from '../../words';
import { next, planIn, START, type Event, type Export } from './machine';

interface Exporting {
  state: Export;
  /** The writes of all sessions, the newest first. */
  runs: ExportRun[];
}

/* The state lives here and not in the view: a write goes on when the person looks at a different step. */
let exporting: Exporting = { state: START, runs: [] };
const listeners = new Set<() => void>();
const update = (change: Partial<Exporting>) => {
  exporting = { ...exporting, ...change };
  listeners.forEach((f) => f());
};
/** Did the event change the state? */
function send(event: Event): boolean {
  const { state } = exporting;
  update({ state: next(state, event) });
  return exporting.state !== state;
}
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
    if (mine === request && send({ type: 'plan', plan })) update({ runs });
  } catch (error) {
    if (mine === request) send({ type: 'problem', problem: error instanceof Error ? error.message : String(error) });
  }
}

async function work(start: Event, request: () => Promise<ExportRun>): Promise<ExportRun | undefined> {
  if (!send(start)) return;
  const run = await attempt(request);
  send({ type: 'end', run: run ?? null });
  void check();
  return run;
}

export const write = () => work({ type: 'write' }, () => api.runExport(getState().session.id));

export async function undoWrite(id: number) {
  const run = await work({ type: 'undo' }, () => api.undoExport(id));
  if (run?.state.is !== 'undone') return;
  if (run.state.failed.length) notify(m.export_undo_partial(), true);
  else notify(m.export_restored());
}

const PAUSE = 300;
let session: number | null = null;

/** The plan for the present session. It loads again a moment after the last change. */
export function useExporter(): Exporting {
  const present = useStore((s) => s.session);
  const person = useStore((s) => s.person);
  const version = useStore((s) => s.library.version);
  useEffect(() => {
    request++;
    send({ type: session === present.id ? 'change' : 'open' });
    session = present.id;
    const timer = setTimeout(check, planIn(exporting.state) ? PAUSE : 0);
    return () => clearTimeout(timer);
  }, [present.id, present.name, present.state, present.step, person, version]);
  return useSyncExternalStore(subscribe, () => exporting);
}
