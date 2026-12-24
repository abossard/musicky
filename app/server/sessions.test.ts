import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { said, type Key, type Said } from '../core/said';
import { newLink } from '../core/graph';
import { EMPTY_SESSION } from '../core/session';
import type { Action, Changed, Person, PersonLayer, ServerEvent, Session, SessionInfo } from '../core/types';
import { isAction } from './actions';
import { openDatabase, type Database } from './database';
import { sendUserErrors } from './userError';
import { createSessions, registerSessions } from './sessions';

let folder: string;
let db: Database;
let server: FastifyInstance;
let sent: ServerEvent[];

async function open() {
  db = openDatabase(join(folder, 'musicky.db'));
  server = Fastify();
  sent = [];
  sendUserErrors(server);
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
  const response = await server.inject({ method, url: path === '/person' ? '/api/person' : `/api/sessions${path}`, payload: body });
  expect(response.statusCode, response.body).toBe(status);
  return response.body ? response.json() : (undefined as R);
}

const create = (name = 'Friday club', copyOf?: number) => call('POST', '', { name, copyOf });
const change = (session: Session, route: 'actions' | 'undo' | 'redo', action?: Action) => call<Changed>('POST', `/${session.id}/${route}`, { action, step: session.step });
const act = async (session: Session, action: Action) => (await change(session, 'actions', action)).session;
const add = (session: Session, ...ids: string[]) => act(session, { type: 'add', ids });
const undo = async (session: Session) => (await change(session, 'undo')).session;
const redo = async (session: Session) => (await change(session, 'redo')).session;
const layer = () => call<PersonLayer>('GET', '/person');
const tracks = (session: Session) => session.state.set.map((s) => s.id).join('');

const added = (count: number) => said('core_step_add_tracks', { count });
const removed = (count: number) => said('core_step_remove_tracks', { count });

test('undo and redo go through the steps and name them', async () => {
  let s = await create();
  expect(s).toMatchObject({ name: 'Friday club', tracks: 0, undo: null, redo: null, state: EMPTY_SESSION });
  s = await add(s, 'a', 'b');
  s = await act(s, { type: 'remove', ids: ['a'] });
  expect(s).toMatchObject({ tracks: 1, undo: removed(1), redo: null });
  s = await undo(s);
  expect([tracks(s), s.undo, s.redo]).toEqual(['ab', added(2), removed(1)]);
  s = await undo(s);
  expect([tracks(s), s.undo, s.redo]).toEqual(['', null, added(2)]);
  expect(tracks(await undo(s))).toBe('');
  s = await redo(await redo(s));
  expect([tracks(s), s.undo, s.redo]).toEqual(['b', removed(1), null]);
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
    const { message } = await call<{ message: Said }>('POST', `/${old.id}/${route}`, { action: { type: 'add', ids: ['b'] }, step: old.step }, 409);
    expect(message).toEqual(said('server_session_changed'));
  }
  expect(tracks(await call('GET', `/${old.id}`))).toBe('x');
  expect(tracks(await add(other, 'y'))).toBe('xy');
});

const grid = { grid: { source: 'virtualdj' as const, bpm: 126, period: 60 / 126, firstDownbeat: 0.2 } };
const tag = (name: string, ...ids: string[]): Action => ({ type: 'tag', ids, tag: name, on: true, before: {} });

test.each<[string, Action, Partial<Person>]>([
  ['an edit of many tracks', { type: 'edit', edits: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`t${i}`, grid])) }, { edits: Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`t${i}`, grid])) }],
  ['a link', { type: 'link', link: newLink('a', 'b') }, { links: { 'a>b': newLink('a', 'b') } }],
  ['a tag', tag('dark', 'a', 'b'), { tags: { a: ['dark'], b: ['dark'] } }],
])('%s is one step, for all sessions, also after a restart', async (_, action, expected) => {
  const before = await layer();
  const s = await act(await add(await create(), 'a'), action);
  const now = await layer();
  expect(now).toEqual({ version: before.version + 1, person: { ...before.person, ...expected } });
  expect(sent.filter((event) => event.type === 'person')).toEqual([{ type: 'person', version: now.version, patch: expected }]);
  await close();
  await open();
  expect(await layer()).toEqual(now);
  const undone = await change(s, 'undo');
  expect([(await layer()).person, tracks(undone.session), undone.stays]).toEqual([before.person, 'a', null]);
  expect((await change(undone.session, 'redo')).person).toEqual({ version: now.version + 2, patch: expected });
  expect((await layer()).person).toEqual(now.person);
});

test('undo in one session keeps what a different session changed later, and says so', async () => {
  const first = await act(await create('First'), tag('dark', 'a', 'b'));
  const second = await act(await create('Second'), tag('late', 'b'));
  const undone = await change(first, 'undo');
  expect(undone.stays).toEqual(said('core_later_stays', { names: [said('core_later_tags', { count: 1 })] }));
  expect(undone.person?.patch).toEqual({ tags: { a: null } });
  expect((await layer()).person.tags).toEqual({ b: ['dark', 'late'] });
  await undo(second);
  expect((await layer()).person.tags).toEqual({ b: ['dark'] });
});

test('a change of the session does not touch the layer', async () => {
  const { version } = await layer();
  const changed = await change(await create(), 'actions', { type: 'add', ids: ['a'] });
  expect([changed.person, (await layer()).version]).toEqual([null, version]);
  expect(sent.map((event) => event.type)).toEqual(['session']);
});

test('a page from before the languages can still send a name as text', async () => {
  expect(isAction({ type: 'together', name: 'put dark on the pad', actions: [{ type: 'remove', ids: ['a'] }] })).toBe(true);
});

test('a change without an effect makes no step', async () => {
  const s = await add(await create(), 'a');
  const same = await add(s, 'a');
  expect([same.step, same.undo]).toEqual([s.step, added(1)]);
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
  expect([tracks(s), s.undo]).toEqual(['a', said('core_step_restore_snapshot', { name: 'First idea' })]);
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
  const changed = await act(await add(first, 'a'), { type: 'add', ids: ['b'], aside: true });
  await call('PATCH', `/${first.id}`, { name: 'Renamed' });
  const list = await call<SessionInfo[]>('GET', '');
  expect(list.map((s) => [s.name, s.tracks])).toEqual([['Renamed', 1], ['Second', 0]]);
  expect(changed.tracks).toBe(1);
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
  ['a restore with a broken state', { type: 'restore', name: 'x', state: { ...EMPTY_SESSION, wish: {} } }],
  ['a wish with one goal', { type: 'wish', wish: { minutes: 60, energy: [5] } }],
  ['a song that is aside in a wrong way', { type: 'replaceSet', set: [{ id: 'a', phase: 'peak', aside: false }] }],
  ['an edit of nothing', { type: 'edit', edits: {} }],
  ['a beat grid without a tempo', { type: 'edit', edits: { a: { grid: { ...grid.grid, bpm: 0 } } } }],
  ['a section with a wrong name', { type: 'edit', edits: { a: { sections: [{ label: 'groove', start: 0, end: 9 }] } } }],
  ['a section that ends before it starts', { type: 'edit', edits: { a: { sections: [{ label: 'drop', start: 9, end: 0 }] } } }],
  ['an empty order', { type: 'order', orders: { all: [] } }],
  ['a link with a wrong rating', { type: 'link', link: { ...newLink('a', 'b'), rating: 4 } }],
  ['a restore without phases', { type: 'restore', name: 'x', state: { ...EMPTY_SESSION, phases: [] } }],
])('%s gives 400 and changes nothing', async (_, action) => {
  const s = await add(await create(), 'a');
  const before = await layer();
  await call('POST', `/${s.id}/actions`, { action, step: s.step }, 400);
  expect(await call('GET', `/${s.id}`)).toEqual(s);
  expect(await layer()).toEqual(before);
});

test.each<[string, Method, string, object | undefined, number, Key]>([
  ['a session without a name', 'POST', '', { name: ' ' }, 400, 'server_name_missing'],
  ['a name that is too long', 'POST', '', { name: 'x'.repeat(201) }, 400, 'server_name_too_long'],
  ['a copy of nothing', 'POST', '', { name: 'Copy', copyOf: 99 }, 404, 'server_session_not_found'],
  ['an unknown session', 'GET', '/99', undefined, 404, 'server_session_not_found'],
  ['a session that is not a number', 'GET', '/one', undefined, 400, 'server_bad_request'],
])('%s: a message for the person', async (_, method, path, body, status, key) => {
  const { message } = await call<{ message: Said }>(method, path, body, status);
  expect(message).toEqual({ say: key });
  expect(await call('GET', '')).toEqual([]);
});
