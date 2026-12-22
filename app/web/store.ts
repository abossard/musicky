import { useSyncExternalStore } from 'react';
import { inScope, sessionGroups, sessionTracks } from '../core/session';
import type { JobStatus, Library, ServerEvent, Session, SessionInfo, SoundGroup, Track, TrackId } from '../core/types';
import { api } from './api';
import { createSaving } from './saving';

export const VIEWS = ['collect', 'explore', 'check', 'build', 'export'] as const;
export type View = (typeof VIEWS)[number];

export interface State {
  status: 'loading' | 'ready' | 'failed';
  library: Library;
  sessions: SessionInfo[];
  session: Session;
  /** Changes that wait because the server does not answer. */
  unsaved: number;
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

const VIEW_KEY = 'musicky.view';
const listeners = new Set<() => void>();
let state = { status: 'loading', view: viewAtStart(), current: null, job: null, notice: null } as unknown as State;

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

/** The step in the address, else the step where the person stopped the last time. */
function viewAtStart(): View {
  const isView = (name: string | null) => VIEWS.includes(name as View);
  return [location.hash.slice(1), localStorage.getItem(VIEW_KEY)].find(isView) as View | undefined ?? 'explore';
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
  localStorage.setItem(VIEW_KEY, view);
  update({ view });
};

export const load = (id: TrackId | null) => update({ current: id });

const SESSION_KEY = 'musicky.session';

export async function start() {
  addEventListener('hashchange', () => goTo(viewAtStart()));
  addEventListener('beforeunload', (event) => state.unsaved && event.preventDefault());
  try {
    const [library, sessions] = await Promise.all([api.library(), api.sessions()]);
    const wanted = Number(localStorage.getItem(SESSION_KEY));
    const known = sessions.find((s) => s.id === wanted) ?? sessions[0];
    await saving.open(() => (known ? api.session(known.id) : api.createSession('First session')));
    update({ library, sessions: known ? sessions : await api.sessions(), status: 'ready', current: state.session.state.set[0]?.id ?? library.tracks[0]?.id ?? null });
    listen();
  } catch (error) {
    update({ status: 'failed', notice: { text: error instanceof Error ? error.message : String(error), failed: true } });
  }
}

function listen() {
  const events = new EventSource('/api/events');
  events.onopen = () => void saving.look();
  events.onmessage = (message) => {
    const event = JSON.parse(message.data) as ServerEvent;
    if (event.type === 'job') {
      if (state.job?.running && !event.job.running) notify(event.job.message, event.job.failed);
      update({ job: event.job });
    } else if (event.type === 'session') void saving.look(event);
    else if (event.version !== state.library.version) void attempt(async () => update({ library: await api.library() }));
  };
}

/* The changes of the session */
const saving = createSaving({ onSession: (session, unsaved) => update({ session, unsaved }), onNews: notify });

export const act = saving.act;

/** The change belongs to the session that is open now, also when a different one opens before it is saved. */
const changeSession = (work: (session: Session) => Promise<Session>) => attempt(() => saving.change(work));
export const undo = () => changeSession(({ id, step }) => api.undo(id, step));
export const redo = () => changeSession(({ id, step }) => api.redo(id, step));
export const renameSession = (name: string) => changeSession(({ id }) => api.renameSession(id, name));
export const saveSnapshot = (name: string) => changeSession(({ id }) => api.saveSnapshot(id, name));
export const deleteSnapshot = (id: number) => changeSession((session) => api.deleteSnapshot(session.id, id));

const show = (find: () => Promise<Session>) =>
  attempt(async () => {
    await saving.open(find);
    localStorage.setItem(SESSION_KEY, String(state.session.id));
    update({ sessions: await api.sessions() });
  });

export const openSession = (id: number) => show(() => api.session(id));
export const createSession = (name: string, copyOf?: number) => show(() => api.createSession(name, copyOf));
export const deleteSession = (id: number) =>
  show(async () => {
    await api.deleteSession(id);
    const [next] = await api.sessions();
    return next ? api.session(next.id) : api.createSession('First session');
  });

export const addToSet = (ids: TrackId[], at?: number) => act({ type: 'add', ids, at });
export const toggleTag = (ids: TrackId[], tag: string) => {
  const on = !ids.every((id) => state.byId.get(id)?.tags.includes(tag));
  act({ type: 'tag', ids, tag, on, before: Object.fromEntries(ids.map((id) => [id, state.byId.get(id)?.tags ?? []])) });
};
