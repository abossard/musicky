import { apply, describe, sameData } from '../core/session';
import type { Action, Session, SessionState } from '../core/types';
import { api, ApiError, NO_ANSWER, noAnswer } from './api';

export interface SavingEvents {
  /** The open session, with the changes that the server does not have yet. `unsaved` is their number when the server does not answer, else 0. */
  onSession(session: Session, unsaved: number): void;
  onNews(text: string, failed?: boolean): void;
}

interface Change {
  session: number;
  action: Action;
}

/** The time between two tries to reach the server, in milliseconds. */
const PAUSE = 2000;
const CHANGED_ELSEWHERE = 409;

/**
 * Brings the changes of the person to the server, in order. The browser shows each change at once.
 * A change waits in a list until the server has it, so it survives a server that is away and a change in a second window.
 * To send a change two times is safe: each action names its result, such as "this track at place 3".
 */
export function createSaving({ onSession, onNews }: SavingEvents) {
  /** What the server knows about each session that was open. */
  const saved = new Map<number, Session>();
  let open = 0;
  let shown: SessionState | null = null;
  let waiting: Change[] = [];
  let isAway = false;
  let queue: Promise<unknown> = Promise.resolve();

  function show() {
    const session = saved.get(open)!;
    const actions = waiting.filter((change) => change.session === open).map((change) => change.action);
    const last = actions.at(-1);
    const state = actions.reduce(apply, session.state);
    // The same object for the same data: the views do not draw again only because the server answers.
    shown = shown && sameData(shown, state) ? shown : state;
    onSession({ ...session, state: shown, ...(last && { undo: describe(last), redo: null }) }, isAway ? waiting.length : 0);
  }

  function inOrder(work: () => Promise<void>): Promise<void> {
    const done = queue.then(work);
    queue = done.catch(() => undefined);
    return done;
  }

  /** Try until the server has the change. An error that the server gives as an answer ends it. */
  async function deliver({ session, action }: Change) {
    for (let isOld = false; ; ) {
      try {
        if (isOld) saved.set(session, await api.session(session));
        isOld = false;
        saved.set(session, await api.act(session, action, saved.get(session)!.step));
        break;
      } catch (error) {
        const { status } = error as ApiError;
        if (status === CHANGED_ELSEWHERE) {
          isOld = true;
          if (!isAway) onNews('This session changed in a different window. Musicky shows both changes.');
        } else if (status === NO_ANSWER) {
          isAway = true;
          show();
          await new Promise((done) => setTimeout(done, PAUSE));
        } else throw error;
      }
    }
    if (isAway) onNews('Musicky answers again. All changes are saved.');
    isAway = false;
  }

  /** Work that only the server can do. It starts after all changes before it are saved. */
  async function ask(work: () => Promise<Session>, opens: boolean) {
    if (isAway) throw noAnswer();
    await inOrder(async () => {
      const session = await work();
      saved.set(session.id, session);
      if (opens) open = session.id;
      show();
    });
  }

  return {
    /** Look for a change from a different window. The news about the own changes come here too, so the answers to them come first. */
    async look(news?: { id: number; step: number }) {
      await inOrder(async () => {
        const known = saved.get(open)!;
        if (news && (news.id !== open || news.step === known.step)) return;
        saved.set(open, await api.session(open));
        show();
      }).catch(() => undefined); // The next change or the next connection tries again.
    },
    act(action: Action) {
      if (!shown || apply(shown, action) === shown) return;
      const change = { session: open, action };
      waiting.push(change);
      show();
      void inOrder(async () => {
        await deliver(change).catch((error: Error) => onNews(error.message, true));
        waiting = waiting.filter((other) => other !== change);
        show();
      });
    },
    /** Undo, redo, and snapshots. `work` gets the session as the server knows it. */
    change(work: (saved: Session) => Promise<Session>) {
      const session = open;
      return ask(() => work(saved.get(session)!), false);
    },
    open: (find: () => Promise<Session>) => ask(find, true),
  };
}
