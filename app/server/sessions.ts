import type { FastifyInstance } from 'fastify';
import type { Said } from '../core/said';
import { applyToPerson, difference, replay, type PersonChange } from '../core/person';
import { said } from '../core/said';
import { apply, describe, EMPTY_SESSION, routeOf } from '../core/session';
import type { Action, Changed, PersonLayer, Session, SessionInfo, SessionState, Snapshot } from '../core/types';
import { isAction, isConsistent } from './actions';
import type { Database } from './database';
import type { Events } from './events';
import { createPersonStore } from './personStore';
import { UserError } from './userError';

export interface Sessions {
  list(): SessionInfo[];
  get(id: number): Session;
  /** A copy has the present state and the snapshots of the other session. Its history starts new. */
  create(name: string, copyOf?: number): Session;
  rename(id: number, name: string): Session;
  delete(id: number): void;
  /** `step` is the step that the browser knows. A different step in the database means that another window made a change: error 409. */
  act(id: number, action: Action, step: number): Changed;
  /** An entry in the layer of the person that changed after this step, for example in a different session, stays as it is. */
  undo(id: number, step: number): Changed;
  redo(id: number, step: number): Changed;
  /** What the person knows about the songs, for all sessions. */
  person(): PersonLayer;
  saveSnapshot(id: number, name: string): Session;
  deleteSnapshot(id: number, snapshot: number): Session;
}

const KEPT_STEPS = 500;

const labelOf = (label: string): Said | string => (label.startsWith('{') ? (JSON.parse(label) as Said) : label);

interface Step {
  step: number;
  /** Said as JSON. Steps from before the languages are plain English. */
  label: string;
  state: string;
  /** PersonChange, or null when the step changed only the session. */
  person: string | null;
}

/**
 * The steps of a session have rising numbers. `sessions.step` is the present one. A number is never used again,
 * also not after undo. So an old number always shows that the browser does not know the newest state.
 */
export function createSessions(db: Database): Sessions {
  type Row = Omit<SessionInfo, 'tracks'> & { step: number; state: string };
  const infos = `SELECT s.id, s.name, s.updated, s.step, p.state
    FROM sessions s JOIN steps p ON p.session = s.id AND p.step = s.step`;
  const allInfos = db.prepare<[], Row>(`${infos} ORDER BY s.updated DESC, s.id DESC`);
  const oneInfo = db.prepare<[number], Row>(`${infos} WHERE s.id = ?`);
  const counted = ({ state, ...row }: Row) => ({ ...row, tracks: routeOf((JSON.parse(state) as SessionState).set).length });
  const stepAt = db.prepare<[number, number], Step>('SELECT step, label, state, person FROM steps WHERE session = ? AND step = ?');
  const stepBefore = db.prepare<[number, number], Step>('SELECT step, label, state, person FROM steps WHERE session = ? AND step < ? ORDER BY step DESC LIMIT 1');
  const stepAfter = db.prepare<[number, number], Step>('SELECT step, label, state, person FROM steps WHERE session = ? AND step > ? ORDER BY step LIMIT 1');
  const snapshotsOf = db.prepare<[number], Omit<Snapshot, 'state'> & { state: string }>('SELECT id, name, created, state FROM snapshots WHERE session = ? ORDER BY id');
  const pointTo = db.prepare('UPDATE sessions SET step = ?, updated = ? WHERE id = ?');
  const now = () => new Date().toISOString();
  const layer = createPersonStore(db);

  function info(id: number) {
    const row = oneInfo.get(id);
    if (!row) throw new UserError(said('server_session_not_found'), 404);
    return counted(row);
  }

  const stateOf = (id: number): SessionState => JSON.parse(stepAt.get(id, info(id).step)!.state);

  function addStep(id: number, label: Said | string, state: SessionState, present: number, person: PersonChange | null = null) {
    const { newest } = db.prepare<[number], { newest: number | null }>('SELECT MAX(step) AS newest FROM steps WHERE session = ?').get(id)!;
    const step = (newest ?? -1) + 1;
    db.prepare('DELETE FROM steps WHERE session = ? AND step > ?').run(id, present);
    db.prepare('INSERT INTO steps (session, step, label, state, person, at) VALUES (?, ?, ?, ?, ?, ?)').run(id, step, typeof label === 'string' ? label : JSON.stringify(label), JSON.stringify(state), person && JSON.stringify(person), now());
    db.prepare('DELETE FROM steps WHERE session = ? AND step NOT IN (SELECT step FROM steps WHERE session = ? ORDER BY step DESC LIMIT ?)').run(id, id, KEPT_STEPS);
    pointTo.run(step, now(), id);
  }

  const get = (id: number): Session => {
    const row = info(id);
    const present = stepAt.get(id, row.step)!;
    const after = stepAfter.get(id, row.step);
    return {
      ...row,
      state: JSON.parse(present.state),
      undo: stepBefore.get(id, row.step) ? labelOf(present.label) : null,
      redo: after ? labelOf(after.label) : null,
      snapshots: snapshotsOf.all(id).map((s) => ({ ...s, state: JSON.parse(s.state) })),
    };
  };

  /** The number of the present step, when the browser knows it too. */
  function presentStep(id: number, known: number): number {
    const { step } = info(id);
    if (step !== known) throw new UserError(said('server_session_changed'), 409);
    return step;
  }

  /** Go to the step before or after the present one. The change of the person layer is in the later one of the two steps. */
  function goTo(id: number, target: Step | undefined, change: string | null | undefined, isUndo: boolean): Changed {
    if (!target) return { session: get(id), person: null, stays: null };
    pointTo.run(target.step, now(), id);
    if (!change) return { session: get(id), person: null, stays: null };
    const { before, after } = JSON.parse(change) as PersonChange;
    const { patch, stays } = replay(layer.read().person, isUndo ? after : before, isUndo ? before : after);
    return { session: get(id), person: layer.write(patch), stays };
  }

  return {
    list: () => allInfos.all().map(counted).map(({ id, name, tracks, updated }) => ({ id, name, tracks, updated })),
    get,
    create: db.transaction((name: string, copyOf?: number) => {
      const state = copyOf === undefined ? EMPTY_SESSION : stateOf(copyOf);
      const id = Number(db.prepare('INSERT INTO sessions (name, updated) VALUES (?, ?)').run(name, now()).lastInsertRowid);
      addStep(id, 'start', state, 0);
      if (copyOf !== undefined) {
        db.prepare('INSERT INTO snapshots (session, name, state, created) SELECT ?, name, state, created FROM snapshots WHERE session = ? ORDER BY id').run(id, copyOf);
      }
      return get(id);
    }),
    rename(id, name) {
      info(id);
      db.prepare('UPDATE sessions SET name = ?, updated = ? WHERE id = ?').run(name, now(), id);
      return get(id);
    },
    delete(id) {
      info(id);
      db.prepare('DELETE FROM sessions WHERE id = ?').run(id);
    },
    act: db.transaction((id: number, action: Action, step: number) => {
      const present = presentStep(id, step);
      const before = stateOf(id);
      const after = apply(before, action);
      if (!isConsistent(after)) throw new UserError(said('server_edit_rejected'));
      const { person } = layer.read();
      const change = difference(person, applyToPerson(person, action));
      if (after !== before || change) addStep(id, describe(action), after, present, change);
      return { session: get(id), person: change && layer.write(change.after), stays: null };
    }),
    undo: db.transaction((id: number, step: number) => {
      const present = presentStep(id, step);
      return goTo(id, stepBefore.get(id, present), stepAt.get(id, present)!.person, true);
    }),
    redo: db.transaction((id: number, step: number) => {
      const next = stepAfter.get(id, presentStep(id, step));
      return goTo(id, next, next?.person, false);
    }),
    person: layer.read,
    saveSnapshot: db.transaction((id: number, name: string) => {
      const state = JSON.stringify(stateOf(id));
      db.prepare('INSERT INTO snapshots (session, name, state, created) VALUES (?, ?, ?, ?)').run(id, name, state, now());
      return get(id);
    }),
    deleteSnapshot(id, snapshot) {
      db.prepare('DELETE FROM snapshots WHERE session = ? AND id = ?').run(id, snapshot);
      return get(id);
    },
  };
}

function wholeNumber(value: unknown): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw new UserError(said('server_bad_request'));
  return n;
}

function nameFrom(body: unknown): string {
  const name = (body as { name?: unknown } | null)?.name;
  if (typeof name !== 'string' || !name.trim()) throw new UserError(said('server_name_missing'));
  if (name.trim().length > 200) throw new UserError(said('server_name_too_long'));
  return name.trim();
}

export function registerSessions(server: FastifyInstance, sessions: Sessions, events: Events) {
  type Request = { Params: { id: string; snapshot: string }; Body: Record<string, unknown> | null };
  const session = '/api/sessions/:id';
  /** A second window shows the change at once: a change of the session in this session, a change of the person layer in all sessions. */
  const tell = (changed: Changed) => {
    const { session, person } = changed;
    if (person) events.send({ type: 'person', ...person });
    events.send({ type: 'session', id: session.id, step: session.step });
    return changed;
  };

  server.get('/api/person', () => sessions.person());
  server.get('/api/sessions', () => sessions.list());
  server.post<Request>('/api/sessions', ({ body }) => sessions.create(nameFrom(body), body?.copyOf == null ? undefined : wholeNumber(body.copyOf)));
  server.get<Request>(session, ({ params }) => sessions.get(wholeNumber(params.id)));
  server.patch<Request>(session, ({ params, body }) => sessions.rename(wholeNumber(params.id), nameFrom(body)));
  server.delete<Request>(session, ({ params }, reply) => {
    const id = wholeNumber(params.id);
    const { step } = sessions.get(id);
    sessions.delete(id);
    // A second window can have this session open.
    events.send({ type: 'session', id, step: step + 1 });
    return reply.code(204).send();
  });
  server.post<Request>(`${session}/actions`, ({ params, body }) => {
    if (!isAction(body?.action)) throw new UserError(said('server_unknown_edit'));
    return tell(sessions.act(wholeNumber(params.id), body.action, wholeNumber(body.step)));
  });
  server.post<Request>(`${session}/undo`, ({ params, body }) => tell(sessions.undo(wholeNumber(params.id), wholeNumber(body?.step))));
  server.post<Request>(`${session}/redo`, ({ params, body }) => tell(sessions.redo(wholeNumber(params.id), wholeNumber(body?.step))));
  server.post<Request>(`${session}/snapshots`, ({ params, body }) => sessions.saveSnapshot(wholeNumber(params.id), nameFrom(body)));
  server.delete<Request>(`${session}/snapshots/:snapshot`, ({ params }) => sessions.deleteSnapshot(wholeNumber(params.id), wholeNumber(params.snapshot)));
}
