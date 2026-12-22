import { useEffect, useEffectEvent } from 'react';
import type { Way } from '../../../core/graph';
import type { Track } from '../../../core/types';
import { hasKeyFocus } from '../../focus';
import type { KeyHint } from '../../Help';
import { getState } from '../../store';
import type { Mode } from './BuildHead';
import { closeChange, goOn, hear, hearOrStop, nextInTour, route, shape, useWork } from './work';

export const BUILD_KEYS: KeyHint[] = [
  { keys: '1, 2, 3, 4, 5, 6, 7, 8, 9', text: 'Hear the change into a song that can come next' },
  { keys: 'Shift 1, Shift 9', text: 'Link this song and go on into it' },
  { keys: 'Space', text: 'Hear the change in focus, or stop it', sometimes: true },
  { keys: 'Enter', text: 'Link the change in focus and go on', sometimes: true },
  { keys: 'R', text: 'The route goes there' },
  { keys: 'N', text: 'The next change that you did not hear yet', sometimes: true },
  { keys: 'W', text: 'Say what you want from the route: its length and its energy' },
  { keys: '/', text: 'Find or add a song' },
];

interface BuildKeys {
  mode: Mode;
  /** The song that goes on, and the songs that can come next. */
  after: Track | undefined;
  ways: Way[];
  nextEnd: () => void;
}

/** The keys for the change in focus and for the ways out. They go before the keys of the deck. */
export function useBuildKeys({ mode, after, ways, nextEnd }: BuildKeys) {
  const shaping = useWork((w) => w.shaping);
  const tour = useWork((w) => w.tour);

  const commandFor = (event: KeyboardEvent): (() => void) | undefined => {
    const { key, code, shiftKey } = event;
    const pair = getState().change;
    // The key with the number, on each keyboard: with Shift, `key` is a different sign.
    const number = /^(?:Digit|Numpad)([1-9])$/.exec(code)?.[1];
    if (number) {
      const way = ways[Number(number) - 1];
      if (!way || !after) return () => undefined;
      const next = { from: after.id, to: way.track.id };
      return () => (shiftKey ? goOn(next) : hear(next, after.id));
    }
    const isForControl = hasKeyFocus(event.target as Element);
    if (pair && key === ' ' && !isForControl) return () => hearOrStop(pair);
    if (pair && key === 'Enter' && !isForControl) return () => goOn(pair);
    if (pair && key === 'r') return () => route(pair);
    if (pair && tour && key === 'n') return () => nextInTour(pair);
    if (key === 'w') return () => shape(!shaping);
    if (key === 'd' && mode === 'list') return nextEnd;
    if (key === 'Escape' && shaping) return () => shape(false);
    if (key === 'Escape' && pair) return closeChange;
    return undefined;
  };
  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    if ((event.target as HTMLElement).matches('input:not([type="range"]), textarea, select') || document.querySelector('dialog[open], [role="menu"]')) return;
    const command = commandFor(event);
    if (!command) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) command();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', listen, true);
    return () => removeEventListener('keydown', listen, true);
  }, []);
}
