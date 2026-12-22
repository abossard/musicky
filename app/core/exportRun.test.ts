import { expect, test } from 'vitest';
import { canUndo, nextRun, type RunEvent, type RunState } from './exportRun';

const failed = [{ id: 'a', reason: 'The disk is full.' }];
const PLANNED: RunState = { is: 'planned' };
const WRITING: RunState = { is: 'writing' };
const DONE: RunState = { is: 'done', written: 2, failed: [], changedFiles: true };
const EMPTY: RunState = { is: 'done', written: 0, failed, changedFiles: false };
const FAILED: RunState = { is: 'failed' };
const PART: RunState = { is: 'undone', written: 2, failed };
const UNDONE: RunState = { is: 'undone', written: 2, failed: [] };

const EVENTS: RunEvent[] = [{ type: 'write' }, { type: 'written', written: 2, failed: [], changedFiles: true }, { type: 'restart' }, { type: 'undo', failed: [] }];

test.each<[string, RunState, (RunState | null)[], boolean]>([
  // The state after each event: write, written, restart, undo. Null: the event changes nothing.
  ['planned', PLANNED, [WRITING, null, null, null], false],
  ['writing', WRITING, [null, DONE, FAILED, null], false],
  ['done', DONE, [null, null, null, UNDONE], true],
  ['done without a changed file', EMPTY, [null, null, null, null], false],
  ['failed', FAILED, [null, null, null, { ...UNDONE, written: null }], true],
  ['undone in part', PART, [null, null, null, UNDONE], true],
  ['undone', UNDONE, [null, null, null, null], false],
])('an export that is %s', (_, state, after, undo) => {
  expect(EVENTS.map((event) => nextRun(state, event))).toEqual(after.map((next) => next ?? state));
  expect(canUndo(state)).toBe(undo);
});

test('an undo keeps the files that did not go back', () => {
  expect(nextRun(DONE, { type: 'undo', failed })).toEqual(PART);
});
