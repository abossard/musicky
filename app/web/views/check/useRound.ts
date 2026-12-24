import { useCallback, useEffect, useRef, useState } from 'react';
import type { Round } from '../../../core/types';
import { api } from '../../api';
import { notify } from '../../notice';
import { m } from '../../words';
import { lateAnswer, nextOpen, withAnswer } from './probe';

/** The given answer stays on the screen this long, in milliseconds. A named bar is easier to miss, so it stays longer. */
const STAY = 450;
const STAY_BAR = 900;
/** Two quick presses of the same answer must not answer the next question, in milliseconds. */
export const DOUBLE_PRESS = 300;

/** The last known round and place. They show at once when the person comes back to this step. */
let known: Round | null | undefined;
let place = 0;
/** The questions that got an answer, the newest last. */
let answered: number[] = [];
/** Answers go to the server one after the other, so the newest answer always wins. */
let saving: Promise<unknown> = Promise.resolve();

export interface OpenRound {
  /** Undefined while it loads. Null when there is no round yet. */
  round: Round | null | undefined;
  /** The question on the screen. It is the number of questions at the end of the round. */
  index: number;
  error: string | null;
  goTo(index: number): void;
  /** Show the question with the newest answer, so the person can change it. */
  goBack(): void;
  answer(value: string): void;
  /** A press just after the next question came. A different answer shows the question before again. False: the press changes nothing. */
  correct(key: string | null): boolean;
  /** The answer that `correct` found, for the question that shows now. It comes only one time. */
  takeLate(): string | null;
  reload(): Promise<void>;
}

export function useRound(): OpenRound {
  const [round, setRound] = useState(known);
  const [index, setIndex] = useState(place);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef(0);
  /** The question that the screen left because of its answer. Null when the person went to this question. */
  const left = useRef<{ index: number; at: number } | null>(null);
  const late = useRef<string | null>(null);

  const show = useCallback((next: Round | null) => {
    known = next;
    setRound(next);
  }, []);

  const goTo = useCallback((next: number) => {
    clearTimeout(timer.current);
    left.current = null;
    place = next;
    setIndex(next);
  }, []);

  const goBack = useCallback(() => {
    const last = answered.pop();
    if (last !== undefined) goTo(last);
  }, [goTo]);

  const reload = useCallback(async () => {
    setError(null);
    try {
      let next: Round | null;
      let saved: typeof saving;
      // An answer that the person gives while the round loads is not in it yet. Then load it again.
      do {
        saved = saving;
        await saved;
        next = await api.round();
      } while (saved !== saving);
      if (next && next.number !== known?.number) {
        answered = [];
        goTo(nextOpen(next, -1));
      }
      show(next);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, [show, goTo]);

  useEffect(() => {
    void reload();
    return () => clearTimeout(timer.current);
  }, [reload]);

  const answer = (value: string) => {
    if (!round) return;
    const { id, title, answer: before } = round.probes[index];
    const next = withAnswer(round, id, value);
    if (answered.at(-1) !== index) answered.push(index);
    show(next);
    saving = saving.then(() => api.answer(id, value)).catch((failure: Error) => {
      if (known) show(withAnswer(known, id, before));
      notify(m.check_answer_not_saved({ title, reason: failure.message }), true);
    });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      goTo(nextOpen(next, index));
      left.current = { index, at: performance.now() };
    }, value.startsWith('bar:') ? STAY_BAR : STAY);
  };

  const correct = (key: string | null) => {
    const before = left.current;
    if (!round || !before || performance.now() - before.at >= DOUBLE_PRESS) return false;
    const value = lateAnswer(round.probes[before.index], key);
    if (value == null) return false;
    late.current = value;
    goTo(before.index);
    return true;
  };

  const takeLate = () => {
    const value = late.current;
    late.current = null;
    return value;
  };

  return { round, index, error, goTo, goBack, answer, correct, takeLate, reload };
}
