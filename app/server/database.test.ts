import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Sqlite from 'better-sqlite3';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { EMPTY_SESSION } from '../core/session';
import { openDatabase } from './database';
import { createSessions } from './sessions';

let folder: string;
beforeEach(() => void (folder = mkdtempSync(join(tmpdir(), 'musicky-database-'))));
afterEach(() => rmSync(folder, { recursive: true }));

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
    CREATE TABLE steps (session INTEGER NOT NULL, step INTEGER NOT NULL, label TEXT NOT NULL, state TEXT NOT NULL, at TEXT NOT NULL, PRIMARY KEY (session, step));
    CREATE TABLE snapshots (id INTEGER PRIMARY KEY, session INTEGER NOT NULL, name TEXT NOT NULL, state TEXT NOT NULL, created TEXT NOT NULL);
    PRAGMA user_version = 3;`);
  const session = (id: number, step: number, updated: string, states: string[]) => {
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?, ?)').run(id, `Session ${id}`, step, updated);
    states.forEach((state, i) => db.prepare('INSERT INTO steps VALUES (?, ?, ?, ?, ?)').run(id, i, `step ${i}`, state, updated));
  };
  session(1, 2, '2026-02-01', [old({}), old({ a: ['dark'] }), old({ a: ['dark'] }, GROUPS), old({ a: ['dark'], gone: ['undone'] }, GROUPS)]);
  session(2, 1, '2026-01-01', [old({ b: ['deep'] }), old({ a: ['vocal'], b: ['deep'] }, NO_GROUPS, ['a', 'b'])]);
  db.prepare('INSERT INTO snapshots VALUES (1, 1, ?, ?, ?)').run('First idea', old({ a: ['first'] }), '2026-01-01');
  db.close();
}

test('tags and groups of old sessions go to the layer of the person, and undo still works', () => {
  const file = join(folder, 'musicky.db');
  oldDatabase(file);
  const db = openDatabase(file);
  const sessions = createSessions(db);
  const state = { ...EMPTY_SESSION, set: [{ id: 'a', phase: 'peak' }] };

  expect(sessions.person().person).toEqual({ edits: {}, links: {}, tags: { a: ['vocal', 'dark'], b: ['deep'] }, groups: GROUPS });
  expect(sessions.get(1)).toMatchObject({ state, undo: 'step 2', redo: 'step 3', snapshots: [{ state }] });
  expect(Object.keys(sessions.get(1).state)).not.toContain('tags');

  expect(sessions.undo(1, 2)).toMatchObject({ person: { patch: { groups: NO_GROUPS } }, stays: null });
  // Track a got a tag from the other session too, so this step cannot go back for it.
  expect(sessions.undo(1, 1)).toMatchObject({ person: null, stays: 'the tags of 1 track' });
  db.close();

  const again = openDatabase(file);
  expect(createSessions(again).person().person.groups).toEqual(NO_GROUPS);
  again.close();
});
