import type { Said } from './said';
import type { TrackId } from './types';

/** A file that stays as it is, and why. The id can be VIRTUALDJ, for the files that belong to no track. */
export interface Failure {
  id: TrackId;
  reason: Said | string;
}

/**
 * The life of one export. Planned: the person sees what is new, and no file changed yet.
 * Done: `failed` holds the files that did not change. Undone: `failed` holds the files that did not go back.
 * Failed: Musicky or the computer stopped in the middle, so nobody knows how many files changed.
 */
export type RunState =
  | { is: 'planned' }
  | { is: 'writing' }
  | { is: 'done'; written: number; failed: Failure[]; changedFiles: boolean }
  | { is: 'failed' }
  | { is: 'undone'; written: number | null; failed: Failure[] };

export type RunEvent =
  | { type: 'write' }
  | { type: 'written'; written: number; failed: Failure[]; changedFiles: boolean }
  /** Musicky starts again and finds an export that did not come to its end. */
  | { type: 'restart' }
  | { type: 'undo'; failed: Failure[] };

/** Is there something that an undo can put back? It can run again for the files that did not go back. */
export const canUndo = (run: RunState) => run.is === 'failed' || (run.is === 'done' && run.changedFiles) || (run.is === 'undone' && run.failed.length > 0);

/** An event that does not fit the state changes nothing. */
export function nextRun(run: RunState, event: RunEvent): RunState {
  switch (event.type) {
    case 'write':
      return run.is === 'planned' ? { is: 'writing' } : run;
    case 'written': {
      const { written, failed, changedFiles } = event;
      return run.is === 'writing' ? { is: 'done', written, failed, changedFiles } : run;
    }
    case 'restart':
      return run.is === 'writing' ? { is: 'failed' } : run;
    case 'undo':
      return canUndo(run) ? { is: 'undone', written: 'written' in run ? run.written : null, failed: event.failed } : run;
  }
}
