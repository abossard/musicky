import { useCallback, useEffect, useRef, useState } from 'react';
import type { Round } from '../../../core/types';
import { api } from '../../api';
import { notify } from '../../store';
import { nextOpen, withAnswer } from './probe';

/** The given answer stays on the screen this long, in milliseconds. A named bar is easier to miss, so it stays longer. */
const STAY = 450;
const STAY_BAR = 900;

/** The last known round. It shows at once when the person comes back to this step. */
let known: Round | null | undefined;
/** Answers go to the server one after the other, so the newest answer always wins. */
let saving: Promise<unknown> = Promise.resolve();

export interface OpenRound {
  /** Undefined while it loads. Null when there is no round yet. */
  round: Round | null | undefined;
  /** The question on the screen. It is the number of questions at the end of the round. */
  index: number;
  error: string | null;
  goTo(index: number): void;
  answer(value: string): void;
  reload(): Promise<void>;
}

export function useRound(): OpenRound {
  const [round, setRound] = useState(known);
  const [index, setIndex] = useState(known ? nextOpen(known, -1) : 0);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef(0);

  const show = useCallback((next: Round | null) => {
    known = next;
    setRound(next);
  }, []);

  const reload = useCallback(async () => {
    setError(null);
    try {
      await saving;
      const next = await api.round();
      if (next && next.number !== known?.number) setIndex(nextOpen(next, -1));
      show(next);
    } catch (failure) {
      setError((failure as Error).message);
    }
  }, [show]);

  useEffect(() => {
    void reload();
    return () => clearTimeout(timer.current);
  }, [reload]);

  const goTo = useCallback((next: number) => {
    clearTimeout(timer.current);
    setIndex(next);
  }, []);

  const answer = (value: string) => {
    if (!round) return;
    const { id, title, answer: before } = round.probes[index];
    const answered = withAnswer(round, id, value);
    show(answered);
    saving = saving.then(() => api.answer(id, value)).catch((failure: Error) => {
      if (known) show(withAnswer(known, id, before));
      notify(`Your answer for "${title}" is not saved. ${failure.message}`, true);
    });
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setIndex(nextOpen(answered, index)), value.startsWith('bar:') ? STAY_BAR : STAY);
  };

  return { round, index, error, goTo, answer, reload };
}
