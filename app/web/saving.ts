import { applyToPerson, difference, withPatch } from '../core/person';
import type { Said } from '../core/said';
import { apply, describe, sameData } from '../core/session';
import type { Action, Changed, Person, PersonLayer, PersonNews, Session, SessionState } from '../core/types';
import { api, ApiError, NO_ANSWER, noAnswer } from './api';
import { m } from './words';

export interface SavingEvents {
  /**
   * The open session and the layer of the person, with the changes that the server does not have yet.
   * `unsaved` is their number when the server does not answer, else 0.
   */
  onWork(session: Session, person: Person, unsaved: number): void;
  onNews(text: string, failed?: boolean): void;
  /** A different window deleted the open session. */
  onGone(): void;
}

interface Change {
  session: number;
  action: Action;
}

/** The time between two tries to reach the server, in milliseconds. */
const PAUSE = 2000;
const CHANGED_ELSEWHERE = 409;
const GONE = 404;

/**
 * Brings the changes of the person to the server, in order. The browser shows each change at once.
 * A change waits in a list until the server has it, so it survives a server that is away and a change in a second window.
 * To send a change two times is safe: each action names its result, such as "this track at place 3".
 */
export function createSaving({ onWork, onNews, onGone }: SavingEvents) {
  /** What the server knows about each session that was open, and about the layer of the person. */
  const saved = new Map<number, Session>();
  let layer: PersonLayer;
  let open = 0;
  let shown: { state: SessionState; person: Person } | null = null;
  let waiting: Change[] = [];
  let isAway = false;
  let queue: Promise<unknown> = Promise.resolve();

  function show() {
    const session = saved.get(open)!;
    const actions = waiting.filter((change) => change.session === open).map((change) => change.action);
    const last = actions.at(-1);
    const state = actions.reduce(apply, session.state);
    // All sessions share the layer of the person, so the changes from the session before are in it too.
    const person = waiting.reduce((now, change) => applyToPerson(now, change.action), layer.person);
    shown = shown ? { state: sameData(shown.state, state) ? shown.state : state, person: keepObjects(shown.person, person) } : { state, person };
    onWork({ ...session, state: shown.state, ...(last && { undo: describe(last), redo: null }) }, shown.person, isAway ? waiting.length : 0);
  }

  function inOrder(work: () => Promise<void>): Promise<void> {
    const done = queue.then(work);
    queue = done.catch(() => undefined);
    return done;
  }

  /** News can come two times or not at all: with the answer to a change, and for all windows. */
  async function takePerson({ version, patch }: PersonNews) {
    if (version <= layer.version) return;
    layer = patch && version === layer.version + 1 ? { version, person: withPatch(layer.person, patch) } : await api.person();
  }

  async function take({ session, person }: Changed) {
    saved.set(session.id, session);
    if (person) await takePerson(person);
  }

  /** Try until the server has the change. An error that the server gives as an answer ends it. */
  async function deliver({ session, action }: Change) {
    for (let isOld = false; ; ) {
      try {
        if (isOld) saved.set(session, await api.session(session));
        isOld = false;
        return await take(await api.act(session, action, saved.get(session)!.step));
      } catch (error) {
        const { status } = error as ApiError;
        if (status === CHANGED_ELSEWHERE) {
          isOld = true;
          if (!isAway) onNews(m.core_both_edits());
        } else if (status === NO_ANSWER) {
          isAway = true;
          show();
          await new Promise((done) => setTimeout(done, PAUSE));
        } else throw error;
      }
    }
  }

  /** Work that only the server can do. It starts after all changes before it are saved. */
  async function ask(work: () => Promise<void>) {
    if (isAway) throw noAnswer();
    await inOrder(async () => {
      await work();
      show();
    });
  }

  /** Look for a change from a different window. The news about the own changes come here too, so the answers to them come first. */
  const listen = (work: () => Promise<void>) => inOrder(work).catch(() => undefined); // The next change or the next connection tries again.

  return {
    onSessionNews: (news?: { id: number; step: number }) =>
      listen(async () => {
        const known = saved.get(open)!;
        if (news && (news.id !== open || news.step === known.step)) return;
        const session = await api.session(open).catch((error: ApiError) => {
          if (error.status === GONE) {
            onNews(m.core_session_deleted());
            onGone();
          }
          throw error;
        });
        saved.set(open, session);
        show();
      }),
    onPersonNews: (news: PersonNews) =>
      listen(async () => {
        const before = layer;
        await takePerson(news);
        if (layer !== before) show();
      }),
    act(action: Action) {
      if (!shown || (apply(shown.state, action) === shown.state && applyToPerson(shown.person, action) === shown.person)) return;
      const change = { session: open, action };
      waiting.push(change);
      show();
      void inOrder(async () => {
        const problem = await deliver(change).catch((error: Error) => error.message);
        waiting = waiting.filter((other) => other !== change);
        const isBack = isAway && !waiting.length;
        if (isBack) isAway = false;
        if (problem) onNews(problem, true);
        else if (isBack) onNews(m.core_back_online());
        show();
      });
    },
    /** Rename and snapshots. `work` gets the session as the server knows it. It belongs to the session that is open now. */
    change(work: (saved: Session) => Promise<Session>): Promise<void> {
      const session = open;
      return ask(async () => void saved.set(session, await work(saved.get(session)!)));
    },
    /** Undo and redo. */
    async step(work: (saved: Session) => Promise<Changed>): Promise<{ moved: boolean; stays: Said | string | null }> {
      const session = open;
      const result = { moved: false, stays: null as Changed['stays'] };
      await ask(async () => {
        const before = saved.get(session)!;
        const answer = await work(before);
        await take(answer);
        Object.assign(result, { moved: answer.session.step !== before.step, stays: answer.stays });
      });
      return result;
    },
    open: (find: () => Promise<Session>) =>
      ask(async () => {
        const session = await find();
        layer ??= await api.person();
        saved.set(session.id, session);
        open = session.id;
      }),
  };
}

/** The new data with the objects of the old data where nothing changed. So the views draw only what is different, and nothing when the server only confirms. */
function keepObjects(old: Person, now: Person): Person {
  const change = old === now ? null : difference(old, now);
  return change ? withPatch(old, change.after) : old;
}
