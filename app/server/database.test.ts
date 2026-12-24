import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Sqlite from 'better-sqlite3';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { said } from '../core/said';
import { EMPTY_SESSION } from '../core/session';
import { openDatabase } from './database';
import { createSessions } from './sessions';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'musicky-database-'))));
afterEach(() => rmSync(folder, { recursive: true }));

const FAILED = [{ id: 'a', reason: 'The disk is full.' }];
const NO_GROUPS = { names: {}, moves: {}, added: [] };
const GROUPS = { names: { 1: 'Warm' }, moves: {}, added: [] };
/** A session state before the layer of the person: tags and groups were in it, and there was no wish. */
const old = (tags: Record<string, string[]>, groups: object = NO_GROUPS, ids = ['a']) => {
  const { scope, phases, targets } = EMPTY_SESSION;
  return JSON.stringify({ scope, phases, set: ids.map((id) => ({ id, phase: 'peak' })), tags, groups, targets });
};

/** A database as Musicky made it before the layer of the person. */
function oldDatabase(file: string) {
  const db = new Sqlite(file);
  db.exec(`
    CREATE TABLE sessions (id INTEGER PRIMARY KEY, name TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL);
    CREATE TABLE steps (session INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, step INTEGER NOT NULL, label TEXT NOT NULL, state TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (session, step));
    CREATE TABLE snapshots (id INTEGER PRIMARY KEY, session INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, name TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL);
    CREATE TABLE export_runs (id INTEGER PRIMARY KEY, session INTEGER REFERENCES sessions(id) ON DELETE SET NULL, at TEXT NOT NULL, list TEXT NOT NULL, result TEXT NOT NULL, backup TEXT NOT NULL, undone INTEGER NOT NULL DEFAULT 0);
    PRAGMA user_version = 3;`);
  const run = (result: object, undone = 0) => db.prepare("INSERT INTO export_runs (at, list, result, backup, undone) VALUES ('2026-01-01', 'Friday', ?, 'backup', ?)").run(JSON.stringify(result), undone);
  run({ written: 3, failed: [], stopped: false, canUndo: true });
  run({ written: 0, failed: FAILED, stopped: false, canUndo: false });
  run({ written: 0, failed: [], stopped: true, canUndo: true });
  run({ written: 3, failed: FAILED, stopped: false, canUndo: true }, 1);
  const session = (id: number, step: number, updated: string, states: string[]) => {
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(id, `Session ${id}`, step, updated);
    states.forEach((state, i) => db.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(id, i, `step ${i}`, state, updated));
  };
  session(1, 2, '2026-02-01', [old({}), old({ a: ['dark'] }), old({ a: ['dark'] }, GROUPS), old({ a: ['dark'], gone: ['undone'] }, GROUPS)]);
  session(2, 1, '2026-01-01', [old({ b: ['deep'] }), old({ a: ['vocal'], b: ['deep'] }, NO_GROUPS, ['a', 'b'])]);
  db.prepare('INSERT INTO snapshots VALUES (1, 1, ?, ?, ?)').run('First idea', old({ a: ['first'] }), '2026-01-01');
  db.prepare('UPDATE export_runs SET session = 2 WHERE id = 1').run();
  db.close();
}

test('tags and groups of old sessions go to the layer of the person, undo still works, old exports keep their history, and no id is used again', () => {
  const file = join(folder, 'musicky.db');
  oldDatabase(file);
  const db = openDatabase(file);
  const sessions = createSessions(db);
  const state = { ...EMPTY_SESSION, set: [{ id: 'a', phase: 'peak' }] };

  expect(sessions.person().person).toEqual({ edits: {}, links: {}, tags: { a: ['vocal', 'dark'], b: ['deep'] }, covers: {}, orders: {}, offers: {}, pad: {}, answered: {} });
  expect(sessions.get(1)).toMatchObject({ state, undo: 'step 2', redo: 'step 3', snapshots: [{ state }] });
  expect(Object.keys(sessions.get(1).state)).not.toContain('tags');

  expect(sessions.undo(1, 2)).toMatchObject({ person: null, stays: null });
  // Track a got a tag from the other session too, so this step cannot go back for it.
  expect(sessions.undo(1, 1)).toMatchObject({ person: null, stays: said('core_later_stays', { names: [said('core_later_tags', { count: 1 })] }) });
  db.close();

  // A database from the time of the sound groups has them in the layer and in the steps.
  const grouped = new Sqlite(file);
  grouped.prepare("INSERT INTO person (part, key, value) VALUES ('groups', '', ?)").run(JSON.stringify(GROUPS));
  grouped.prepare('UPDATE steps SET person = ? WHERE session = 1 AND step = 1').run(JSON.stringify({ before: { tags: { c: null }, groups: NO_GROUPS }, after: { tags: { c: ['dark'] }, groups: GROUPS } }));
  grouped.close();

  const again = openDatabase(file);
  const later = createSessions(again);
  expect(Object.keys(later.person().person)).not.toContain('groups');
  expect(later.redo(1, 0)).toMatchObject({ person: { patch: { tags: { c: ['dark'] } } }, stays: null });
  expect(later.undo(1, 1)).toMatchObject({ person: { patch: { tags: { c: null } } }, stays: null });
  expect(again.prepare<[], string>('SELECT state FROM export_runs ORDER BY id').pluck().all().map((state) => JSON.parse(state))).toEqual([
    { is: 'done', written: 3, failed: [], changedFiles: true },
    { is: 'done', written: 0, failed: FAILED, changedFiles: false },
    { is: 'failed' },
    { is: 'undone', written: 3, failed: FAILED },
  ]);

  // A window can still have changes for a deleted session, so its id is not used again.
  const runSessions = again.prepare<[], number | null>('SELECT session FROM export_runs ORDER BY id').pluck();
  expect(runSessions.all()).toEqual([2, null, null, null]);
  later.delete(2);
  expect(runSessions.all()).toEqual([null, null, null, null]);
  expect(again.prepare('SELECT count(*) FROM steps WHERE session = 2').pluck().get()).toBe(0);
  expect(later.create('New').id).toBe(3);
  again.close();
});
