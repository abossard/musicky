import type { ExportPlan, ExportRun } from '../../../core/types';

/**
 * What Export shows. Checking: a new plan is on its way, and the old one stays on the screen. `last` is the run that ended last while the app is open.
 * The life of the run itself is in `core/exportRun.ts`.
 */
export type Export =
  | { is: 'checking'; plan: ExportPlan | null; last: ExportRun | null }
  | { is: 'planned'; plan: ExportPlan; last: ExportRun | null }
  | { is: 'failed'; problem: string; last: ExportRun | null }
  | { is: 'writing'; plan: ExportPlan }
  | { is: 'undoing'; plan: ExportPlan | null };

export type Event =
  /** A different session is open. */
  | { type: 'open' }
  /** The set, the songs or the places to write changed. */
  | { type: 'change' }
  | { type: 'plan'; plan: ExportPlan }
  | { type: 'problem'; problem: string }
  | { type: 'write' }
  | { type: 'undo' }
  /** The write or the undo came to its end. Null: the server refused it. */
  | { type: 'end'; run: ExportRun | null };

export const START: Export = { is: 'checking', plan: null, last: null };

const isBusy = (state: Export): state is Extract<Export, { is: 'writing' | 'undoing' }> => state.is === 'writing' || state.is === 'undoing';
export const planIn = (state: Export) => ('plan' in state ? state.plan : null);

/** Pure. An event that does not fit the state changes nothing. A write goes on when the person looks at something else. */
export function next(state: Export, event: Event): Export {
  if (event.type === 'end') return isBusy(state) ? { is: 'checking', plan: state.plan, last: event.run } : state;
  if (isBusy(state)) return state;
  switch (event.type) {
    case 'open':
      return START;
    case 'change':
      return { is: 'checking', plan: planIn(state), last: state.last };
    case 'plan':
      return { is: 'planned', plan: event.plan, last: state.last };
    case 'problem':
      return { is: 'failed', problem: event.problem, last: state.last };
    case 'write':
      return state.is === 'planned' ? { is: 'writing', plan: state.plan } : state;
    case 'undo':
      return state.is === 'checking' ? state : { is: 'undoing', plan: planIn(state) };
  }
}
