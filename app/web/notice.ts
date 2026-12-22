import { useSyncExternalStore } from 'react';

/** One short message for the person. */
interface Notice {
  text: string;
  failed: boolean;
}

let notice: Notice | null = null;
let timer = 0;
const listeners = new Set<() => void>();

function show(next: Notice | null) {
  notice = next;
  listeners.forEach((f) => f());
}

export function notify(text: string, failed = false) {
  clearTimeout(timer);
  show({ text, failed });
  timer = window.setTimeout(() => show(null), failed ? 8000 : 3500);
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

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
/** The message on the screen now. */
export const useNotice = () => useSyncExternalStore(subscribe, () => notice);
