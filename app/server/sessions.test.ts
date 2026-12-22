import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { EMPTY_SESSION } from '../core/session';
import type { Action, ServerEvent, Session, SessionInfo } from '../core/types';
import { openDatabase, type Database } from './database';
import { createSessions, registerSessions } from './sessions';

let folder: string;
let db: Database;
let server: FastifyInstance;
let sent: ServerEvent[];

async function open() {
  db = openDatabase(join(folder, 'musicky.db'));
  server = Fastify();
  sent = [];
  registerSessions(server, createSessions(db), { send: (event) => sent.push(event) });
  await server.ready();
}

async function close() {
  await server.close();
  db.close();
}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'musicky-sessions-'));
  await open();
});
afterEach(async () => {
  await close();
  rmSync(folder, { recursive: true });
});

type Method = 'GET' | 'POST' | 'PATCH' | 'DELETE';
async function call<R = Session>(method: Method, path: string, body?: object, status = 200): Promise<R> {
  const response = await server.inject({ method, url: `/api/sessions${path}`, payload: body });
  expect(response.statusCode, response.body).toBe(status);
  return response.body ? response.json() : (undefined as R);
}

const create = (name = 'Friday club', copyOf?: number) => call('POST', '', { name, copyOf });
const act = (session: Session, action: Action) => call('POST', `/${session.id}/actions`, { action, step: session.step });
const add = (session: Session, ...ids: string[]) => act(session, { type: 'add', ids });
const undo = (session: Session) => call('POST', `/${session.id}/undo`, { step: session.step });
const redo = (session: Session) => call('POST', `/${session.id}/redo`, { step: session.step });
const tracks = (session: Session) => session.state.set.map((s) => s.id).join('');

test('undo and redo go through the steps and name them', async () => {
  let s = await create();
  expect(s).toMatchObject({ name: 'Friday club', tracks: 0, undo: null, redo: null, state: EMPTY_SESSION });
  s = await add(s, 'a', 'b');
  s = await act(s, { type: 'remove', ids: ['a'] });
  expect(s).toMatchObject({ tracks: 1, undo: 'remove 1 track', redo: null });
  s = await undo(s);
  expect([tracks(s), s.undo, s.redo]).toEqual(['ab', 'add 2 tracks', 'remove 1 track']);
  s = await undo(s);
  expect([tracks(s), s.undo, s.redo]).toEqual(['', null, 'add 2 tracks']);
  expect(tracks(await undo(s))).toBe('');
  s = await redo(await redo(s));
  expect([tracks(s), s.undo, s.redo]).toEqual(['b', 'remove 1 track', null]);
  expect(tracks(await redo(s))).toBe('b');
});

test('a new change after undo removes the later steps', async () => {
  const s = await add(await add(await create(), 'a'), 'b');
  const changed = await add(await undo(s), 'c');
  expect([tracks(changed), changed.redo]).toEqual(['ac', null]);
  expect(tracks(await redo(changed))).toBe('ac');
  expect(tracks(await undo(changed))).toBe('a');
});

test('a window with an old step gets 409, also when the other window made undo and a new change', async () => {
  const old = await add(await create(), 'a');
  const other = await add(await undo(old), 'x');
  expect(sent.at(-1)).toEqual({ type: 'session', id: old.id, step: other.step });
  for (const route of ['actions', 'undo', 'redo']) {
    const { message } = await call<{ message: string }>('POST', `/${old.id}/${route}`, { action: { type: 'add', ids: ['b'] }, step: old.step }, 409);
    expect(message).toMatch(/different window/);
  }
  expect(tracks(await call('GET', `/${old.id}`))).toBe('x');
  expect(tracks(await add(other, 'y'))).toBe('xy');
});

test('a change without an effect makes no step', async () => {
  const s = await add(await create(), 'a');
  const same = await add(s, 'a');
  expect([same.step, same.undo]).toEqual([s.step, 'add 1 track']);
});

test('keeps 500 steps, and undo works back to the oldest', async () => {
  let s = await create();
  for (let i = 0; i < 510; i++) s = await add(s, `${i} `);
  expect(db.prepare('SELECT COUNT(*) AS n FROM steps WHERE session = ?').get(s.id)).toEqual({ n: 500 });
  let undone = 0;
  while (s.undo) {
    s = await undo(s);
    undone++;
  }
  expect([undone, s.tracks]).toEqual([499, 11]);
  expect(tracks(await redo(s))).toMatch(/10 11 $/);
});

test('all work is there after a restart, and undo still works', async () => {
  let s = await add(await add(await create(), 'a', 'b'), 'c');
  await call('POST', `/${s.id}/snapshots`, { name: 'First idea' });
  s = await undo(s);
  await close();
  await open();
  const again = await call('GET', `/${s.id}`);
  expect(again).toEqual({ ...s, updated: again.updated });
  const redone = await redo(again);
  expect(tracks(redone)).toBe('abc');
  expect(tracks(await undo(await undo(redone)))).toBe('');
});

test('a snapshot keeps its state, and the return to it can be undone', async () => {
  let s = await add(await create(), 'a');
  s = await call('POST', `/${s.id}/snapshots`, { name: ' First idea ' });
  s = await add(s, 'b');
  const [snapshot] = s.snapshots;
  expect(snapshot).toMatchObject({ name: 'First idea', state: { set: [{ id: 'a' }] } });
  s = await act(s, { type: 'restore', state: snapshot.state, name: snapshot.name });
  expect([tracks(s), s.undo]).toEqual(['a', 'return to First idea']);
  expect(tracks(await undo(s))).toBe('ab');
  expect((await call('DELETE', `/${s.id}/snapshots/${snapshot.id}`)).snapshots).toEqual([]);
});

test('a copy has the state and the snapshots, and it is independent', async () => {
  let first = await add(await create(), 'a', 'b');
  first = await call('POST', `/${first.id}/snapshots`, { name: 'First idea' });
  const copy = await create('Saturday', first.id);
  expect(copy).toMatchObject({ name: 'Saturday', state: first.state, undo: null, snapshots: [{ name: 'First idea' }] });
  await add(copy, 'c');
  await call('DELETE', `/${copy.id}/snapshots/${copy.snapshots[0].id}`);
  expect(await call('GET', `/${first.id}`)).toEqual(first);
});

test('the list shows the newest work first, and delete removes a session with its steps', async () => {
  const first = await create('First');
  const second = await create('Second');
  await new Promise((r) => setTimeout(r, 3));
  await add(first, 'a');
  await call('PATCH', `/${first.id}`, { name: 'Renamed' });
  const list = await call<SessionInfo[]>('GET', '');
  expect(list.map((s) => [s.name, s.tracks])).toEqual([['Renamed', 1], ['Second', 0]]);
  await call('DELETE', `/${second.id}`, undefined, 204);
  await call('GET', `/${second.id}`, undefined, 404);
  expect(db.prepare('SELECT COUNT(*) AS n FROM steps WHERE session = ?').get(second.id)).toEqual({ n: 0 });
});

const target = { hidden: true, visible: true, cues: true, list: true };
test.each<[string, unknown]>([
  ['no action', undefined],
  ['an unknown type', { type: 'explode' }],
  ['a type from the object itself', { type: 'toString' }],
  ['no tracks', { type: 'add', ids: [] }],
  ['a track that is not text', { type: 'add', ids: [7] }],
  ['far too many tracks', { type: 'add', ids: Array(20_001).fill('a') }],
  ['a place that is not a number', { type: 'move', ids: ['a'], to: '3' }],
  ['a phase that is not in the list', { type: 'phase', ids: ['a'], phase: 'nowhere' }],
  ['a set with a track two times', { type: 'replaceSet', set: [{ id: 'a', phase: 'peak' }, { id: 'a', phase: 'peak' }] }],
  ['an empty name', { type: 'addPhase', name: ' ' }],
  ['targets with a hole', { type: 'targets', targets: { ...target, cues: undefined } }],
  ['a restore with a broken state', { type: 'restore', name: 'x', state: { ...EMPTY_SESSION, groups: {} } }],
  ['a restore without phases', { type: 'restore', name: 'x', state: { ...EMPTY_SESSION, phases: [] } }],
])('%s gives 400 and changes nothing', async (_, action) => {
  const s = await add(await create(), 'a');
  await call('POST', `/${s.id}/actions`, { action, step: s.step }, 400);
  expect(await call('GET', `/${s.id}`)).toEqual(s);
});

test.each<[string, Method, string, object | undefined, number]>([
  ['a session without a name', 'POST', '', { name: ' ' }, 400],
  ['a name that is too long', 'POST', '', { name: 'x'.repeat(201) }, 400],
  ['a copy of nothing', 'POST', '', { name: 'Copy', copyOf: 99 }, 404],
  ['an unknown session', 'GET', '/99', undefined, 404],
  ['a session that is not a number', 'GET', '/one', undefined, 400],
])('%s: a message for the person', async (_, method, path, body, status) => {
  const { message } = await call<{ message: string }>(method, path, body, status);
  expect(message).toMatch(/^[A-Z].*\.$/);
  expect(await call('GET', '')).toEqual([]);
});
