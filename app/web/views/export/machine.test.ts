import { expect, it } from 'vitest';
import type { ExportPlan, ExportRun } from '../../../core/types';
import { next, START, type Event, type Export } from './machine';

const plan: ExportPlan = { changes: [], outside: [], list: 'Friday', more: null, virtualDj: 'closed' };
const fresh = { ...plan, list: 'Saturday' };
const run: ExportRun = { id: 1, at: '', list: 'Friday', more: null, state: { is: 'done', written: 1, failed: [], changedFiles: true }, canUndo: true };

const EVENTS: Event[] = [{ type: 'open' }, { type: 'change' }, { type: 'plan', plan: fresh }, { type: 'problem', problem: 'No.' }, { type: 'write' }, { type: 'undo' }, { type: 'end', run }];
const checking: Export = { is: 'checking', plan, last: null };
const planned: Export = { is: 'planned', plan, last: run };
const failed: Export = { is: 'failed', problem: 'No.', last: null };

it.each<[string, Export, (Export | null)[]]>([
  // The state after each event: open, change, plan, problem, write, undo, end. Null: the event changes nothing.
  ['checking', checking, [START, checking, { ...planned, plan: fresh, last: null }, failed, null, null, null]],
  ['planned', planned, [START, { ...checking, last: run }, { ...planned, plan: fresh }, { ...failed, last: run }, { is: 'writing', plan }, { is: 'undoing', plan }, null]],
  ['failed', failed, [START, { ...checking, plan: null }, { ...planned, plan: fresh, last: null }, failed, null, { is: 'undoing', plan: null }, null]],
  ['writing', { is: 'writing', plan }, [null, null, null, null, null, null, { ...checking, last: run }]],
  ['undoing', { is: 'undoing', plan }, [null, null, null, null, null, null, { ...checking, last: run }]],
])('Export that is %s', (_, state, after) => {
  expect(EVENTS.map((event) => next(state, event))).toEqual(after.map((expected) => expected ?? state));
});
