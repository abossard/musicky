import { useSyncExternalStore } from 'react';
import { graphOf, type Graph } from '../core/graph';
import { changedParts, shownGroups, shownTrack, type ChangedPart } from '../core/layers';
import type { JobStatus, Library, OnlineState, Person, ServerEvent, Session, SessionInfo, SoundGroup, Track, TrackId } from '../core/types';
import { api } from './api';
import { attempt, notify } from './notice';
import { createSaving } from './saving';

/* The one door to the state. It has more functions than other modules, because each view reads the state and acts here, and nowhere else. */

export const VIEWS = ['collect', 'explore', 'check', 'build', 'export'] as const;
export type View = (typeof VIEWS)[number];

export interface State {
  status: 'loading' | 'ready' | 'failed';
  /** The source: the analysis, the MP3 tags and VirtualDJ. */
  library: Library;
  sessions: SessionInfo[];
  session: Session;
  /** What the person knows about the songs, for all sessions: edits, links, tags, sound groups. */
  person: Person;
  /** Changes that wait because the server does not answer. */
  unsaved: number;
  /** The library with the layer of the person on top. Derived, never set directly. A track keeps its object until its own data changes. */
  tracks: Track[];
  byId: Map<TrackId, Track>;
  groups: SoundGroup[];
  /** The links of the person between the tracks of the library. Derived. */
  graph: Graph;
  view: View;
  /** The track in the deck. */
  current: TrackId | null;
  /** The two songs in focus in Build. The deck shows how one goes into the other. */
  change: { from: TrackId; to: TrackId } | null;
  job: JobStatus | null;
  /** The permission to ask for pictures and texts. */
  online: OnlineState;
}

const VIEW_KEY = 'musicky.view';
const TRACK_KEY = 'musicky.track';
const listeners = new Set<() => void>();
let state = { status: 'loading', view: viewAtStart(), current: null, change: null, job: null, online: { allowed: null, open: 0 } } as unknown as State;
let sources = new Map<TrackId, Track>();

export const getState = () => state;

function update(change: Partial<State>) {
  const next = { ...state, ...change };
  if (next.library && next.person) derive(next, state);
  state = next;
  listeners.forEach((f) => f());
}

/** Only what depends on a change is new. */
function derive(next: State, { library, person, tracks }: State) {
  const isNewLibrary = next.library !== library;
  if (isNewLibrary) sources = new Map(next.library.tracks.map((t) => [t.id, t]));
  const { edits, orders, tags, covers, groups, links } = next.person;
  if (isNewLibrary || edits !== person?.edits || orders !== person.orders || tags !== person.tags || covers !== person.covers || groups !== person.groups) {
    const shown = next.library.tracks.map((t) => shownTrack(t, next.person));
    if (isNewLibrary || shown.some((t, i) => t !== tracks[i])) {
      next.tracks = shown;
      next.byId = new Map(shown.map((t) => [t.id, t]));
    }
    next.groups = shownGroups(next.library.groups, next.person, next.tracks);
  }
  if (isNewLibrary || links !== person?.links) next.graph = graphOf(Object.values(links), sources.keys());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};

/** The selector must return a value from the state, not a new object. */
export const useStore = <R>(select: (s: State) => R): R => useSyncExternalStore(subscribe, () => select(state));

/** The track without the layer of the person. */
export const sourceOf = (id: TrackId): Track | undefined => sources.get(id);

const NOTHING: readonly ChangedPart[] = [];
/** The parts of the track that the person changed. The same answer is the same object, so it works in `useStore`. */
export function changedOf(id: TrackId): readonly ChangedPart[] {
  const source = sources.get(id);
  return source ? changedParts(source, state.person) : NOTHING;
}

/* Where the person looks */

/** The step in the address, else the step where the person stopped the last time. */
function viewAtStart(): View {
  const isView = (name: string | null) => VIEWS.includes(name as View);
  return [location.hash.slice(1), localStorage.getItem(VIEW_KEY)].find(isView) as View | undefined ?? 'explore';
}

export const goTo = (view: View) => {
  history.replaceState(null, '', `#${view}`);
  localStorage.setItem(VIEW_KEY, view);
  update({ view });
};

/** Put a track into the deck. It is there again after a reload. */
export function load(id: TrackId | null) {
  if (id) localStorage.setItem(TRACK_KEY, id);
  update({ current: id });
}

/** Put the change between two songs in focus. */
export const lookAt = (change: State['change']) => update({ change });

/* The work of the person */

const saving = createSaving({ onWork: (session, person, unsaved) => update({ session, person, unsaved }), onNews: notify });

/** The one way to change the session and the layer of the person. The screen shows it at once, and it is one step with undo. */
export const act = saving.act;

/** The change can be in a view that is not open, so a message names it. */
async function step(done: string, work: Parameters<typeof saving.step>[0]) {
  const result = await attempt(() => saving.step(work));
  if (!result?.moved) return;
  const name = done === 'Undone' ? state.session.redo : state.session.undo;
  notify(`${done}: ${name}.${result.stays ? ` A later change stays: ${result.stays}.` : ''}`);
}
export const undo = () => step('Undone', ({ id, step }) => api.undo(id, step));
export const redo = () => step('Redone', ({ id, step }) => api.redo(id, step));

const SESSION_KEY = 'musicky.session';

const show = (find: () => Promise<Session>) =>
  attempt(async () => {
    await saving.open(find);
    localStorage.setItem(SESSION_KEY, String(state.session.id));
    update({ change: null, sessions: await api.sessions() });
  });
const change = (work: (session: Session) => Promise<Session>) => attempt(() => saving.change(work));

/** The sessions and their snapshots. Rename and snapshots belong to the open session. */
export const sessions = {
  open: (id: number) => show(() => api.session(id)),
  create: (name: string, copyOf?: number) => show(() => api.createSession(name, copyOf)),
  delete: (id: number) =>
    show(async () => {
      await api.deleteSession(id);
      const [next] = await api.sessions();
      return next ? api.session(next.id) : api.createSession('First session');
    }),
  rename: (name: string) => change(({ id }) => api.renameSession(id, name)),
  saveSnapshot: (name: string) => change(({ id }) => api.saveSnapshot(id, name)),
  deleteSnapshot: (id: number) => change((session) => api.deleteSnapshot(session.id, id)),
};

export async function start() {
  addEventListener('hashchange', () => goTo(viewAtStart()));
  addEventListener('beforeunload', (event) => state.unsaved && event.preventDefault());
  try {
    const [library, sessions] = await Promise.all([api.library(), api.sessions()]);
    const wanted = Number(localStorage.getItem(SESSION_KEY));
    const known = sessions.find((s) => s.id === wanted) ?? sessions[0];
    await saving.open(() => (known ? api.session(known.id) : api.createSession('First session')));
    const last = library.tracks.find((t) => t.id === localStorage.getItem(TRACK_KEY));
    update({ library, sessions: known ? sessions : await api.sessions(), status: 'ready', ...(!library.tracks.length && { view: 'collect' as const }), current: last?.id ?? state.session.state.set[0]?.id ?? library.tracks[0]?.id ?? null });
    listen();
  } catch (error) {
    update({ status: 'failed' });
    notify(error instanceof Error ? error.message : String(error), true);
  }
}

function listen() {
  const events = new EventSource('/api/events');
  events.onopen = () => void saving.onSessionNews();
  events.onmessage = (message) => {
    const event = JSON.parse(message.data) as ServerEvent;
    switch (event.type) {
      case 'job':
        if (state.job?.running && !event.job.running) notify(event.job.message, event.job.failed);
        return update({ job: event.job });
      case 'session':
        return void saving.onSessionNews(event);
      case 'person':
        return void saving.onPersonNews(event);
      case 'online':
        return update({ online: event });
      case 'wave':
        return void dispatchEvent(new CustomEvent('musicky:wave', { detail: event }));
      case 'library':
        if (event.version !== state.library.version) void attempt(async () => update({ library: await api.library() }));
    }
  };
}
