import { useSyncExternalStore } from 'react';
import { apply, inScope, sessionGroups, sessionTracks } from '../core/session';
import type { Action, JobStatus, Library, ServerEvent, Session, SessionInfo, SoundGroup, Track, TrackId } from '../core/types';
import { api, ApiError } from './api';

export const VIEWS = ['collect', 'explore', 'check', 'build', 'export'] as const;
export type View = (typeof VIEWS)[number];

export interface State {
  status: 'loading' | 'ready' | 'failed';
  library: Library;
  sessions: SessionInfo[];
  session: Session;
  /** The library with the changes of this session. Derived, never set directly. */
  tracks: Track[];
  byId: Map<TrackId, Track>;
  groups: SoundGroup[];
  view: View;
  /** The track in the deck. */
  current: TrackId | null;
  job: JobStatus | null;
  /** One short message for the person. */
  notice: { text: string; failed: boolean } | null;
}

const listeners = new Set<() => void>();
let state = { status: 'loading', view: viewFromHash(), current: null, job: null, notice: null } as unknown as State;

export const getState = () => state;

function update(change: Partial<State>) {
  const next = { ...state, ...change };
  if (next.library && next.session && (next.library !== state.library || next.session.state !== state.session?.state)) {
    next.tracks = sessionTracks(next.library.tracks, next.session.state);
    next.byId = new Map(next.tracks.map((t) => [t.id, t]));
    next.groups = sessionGroups(next.library.groups, next.session.state, next.tracks);
  }
  state = next;
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** The selector must return a value from the state, not a new object. */
export const useStore = <R>(select: (s: State) => R): R => useSyncExternalStore(subscribe, () => select(state));

export const scopeTracks = (s: State = state) => s.tracks.filter((t) => inScope(t, s.session.state));

function viewFromHash(): View {
  const name = location.hash.slice(1) as View;
  return VIEWS.includes(name) ? name : 'explore';
}

let noticeTimer = 0;
export function notify(text: string, failed = false) {
  clearTimeout(noticeTimer);
  update({ notice: { text, failed } });
  noticeTimer = window.setTimeout(() => update({ notice: null }), failed ? 8000 : 3500);
}

/** Run a request. Show the reason when it fails. */
export async function attempt<R>(work: () => Promise<R>): Promise<R | undefined> {
  try {
    return await work();
  } catch (error) {
    notify(error instanceof Error ? error.message : String(error), true);
    return undefined;
  }
}

export const goTo = (view: View) => {
  history.replaceState(null, '', `#${view}`);
  update({ view });
};

export const load = (id: TrackId | null) => update({ current: id });

const SESSION_KEY = 'musicky.session';

export async function start() {
  addEventListener('hashchange', () => update({ view: viewFromHash() }));
  try {
    const [library, sessions] = await Promise.all([api.library(), api.sessions()]);
    const wanted = Number(localStorage.getItem(SESSION_KEY));
    const known = sessions.find((s) => s.id === wanted) ?? sessions[0];
    const session = known ? await api.session(known.id) : await api.createSession('First session');
    update({ library, session, sessions: known ? sessions : await api.sessions(), status: 'ready', current: session.state.set[0]?.id ?? library.tracks[0]?.id ?? null });
    listen();
  } catch (error) {
    update({ status: 'failed', notice: { text: error instanceof Error ? error.message : String(error), failed: true } });
  }
}

function listen() {
  const events = new EventSource('/api/events');
  // A job can start or stop while this window is not connected.
  events.onopen = () => void attempt(async () => update({ job: await api.job() }));
  events.onmessage = (message) => {
    const event = JSON.parse(message.data) as ServerEvent;
    if (event.type === 'job') update({ job: event.job });
    else if (event.version !== state.library.version) void attempt(async () => update({ library: await api.library() }));
  };
}

/* Session changes go to the server in order. The browser shows each change at once. */
let queue: Promise<unknown> = Promise.resolve();
let waiting = 0;

function sync(work: () => Promise<Session>) {
  waiting++;
  queue = queue.then(async () => {
    try {
      const session = await work();
      waiting--;
      // While more changes wait, only the position in the history is news.
      update({ session: waiting ? { ...session, state: state.session.state } : session });
    } catch (error) {
      waiting--;
      const changedElsewhere = error instanceof ApiError && error.status === 409;
      notify(changedElsewhere ? 'This session changed in a different window. Musicky loaded the newest state.' : (error as Error).message, !changedElsewhere);
      const session = await api.session(state.session.id).catch(() => null);
      if (session) update({ session });
    }
  });
  return queue;
}

export function act(action: Action) {
  const next = apply(state.session.state, action);
  if (next === state.session.state) return;
  update({ session: { ...state.session, state: next } });
  void sync(() => api.act(state.session.id, action, state.session.step));
}

export const undo = () => sync(() => api.undo(state.session.id));
export const redo = () => sync(() => api.redo(state.session.id));
export const saveSnapshot = (name: string) => sync(() => api.saveSnapshot(state.session.id, name));
export const deleteSnapshot = (id: number) => sync(() => api.deleteSnapshot(state.session.id, id));

/** Open a session only after all changes to the present one are saved. */
async function show(find: () => Promise<Session>) {
  await queue;
  const session = await find();
  localStorage.setItem(SESSION_KEY, String(session.id));
  update({ session, sessions: await api.sessions() });
}

export const openSession = (id: number) => attempt(() => show(() => api.session(id)));
export const createSession = (name: string, copyOf?: number) => attempt(() => show(() => api.createSession(name, copyOf)));
export const renameSession = (name: string) => attempt(() => show(() => api.renameSession(state.session.id, name)));
export const deleteSession = (id: number) =>
  attempt(() =>
    show(async () => {
      await api.deleteSession(id);
      const [next] = await api.sessions();
      return next ? api.session(next.id) : api.createSession('First session');
    }),
  );

export const addToSet = (ids: TrackId[], at?: number) => act({ type: 'add', ids, at });
export const toggleTag = (ids: TrackId[], tag: string) => {
  const on = !ids.every((id) => state.byId.get(id)?.tags.includes(tag));
  act({ type: 'tag', ids, tag, on, before: Object.fromEntries(ids.map((id) => [id, state.byId.get(id)?.tags ?? []])) });
};
