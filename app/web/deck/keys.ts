import { useEffect } from 'react';
import { barLength } from '../../core/bars';
import { openHelp, viewOwns } from '../Help';
import { player } from '../player';
import { getState, goTo, load, scopeTracks, VIEWS } from '../store';
import { positionOf } from './position';

const NAMES: Record<string, string> = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right' };

const nameOf = (event: KeyboardEvent) => {
  const name = (NAMES[event.key] ?? event.key).toUpperCase();
  return event.shiftKey && name.length > 1 ? `SHIFT ${name}` : name;
};

const current = () => {
  const { byId, current: id } = getState();
  return id ? byId.get(id) : undefined;
};

function toggleDeck() {
  const track = current();
  if (track) player.toggle(track);
}

function jump(bars: number) {
  const track = current();
  if (track) player.seek(track, Math.max(0, Math.min(track.duration, positionOf(track) + bars * barLength(track.grid))));
}

export function playRandom() {
  const tracks = scopeTracks().filter((t) => !t.missing && t.id !== getState().current);
  const track = tracks[Math.floor(Math.random() * tracks.length)];
  if (!track) return;
  load(track.id);
  player.play(track);
}

const ACTIONS: Record<string, () => void> = {
  SPACE: toggleDeck,
  LEFT: () => jump(-4),
  RIGHT: () => jump(4),
  S: playRandom,
  '?': openHelp,
  ...Object.fromEntries(VIEWS.map((view, i) => [String(i + 1), () => goTo(view)])),
};

const WRITING = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';
const LISTS = '.list, table, [role="listbox"], [role="grid"], [role="radiogroup"]';

/** Is this key for the thing that has the focus, and not for the deck? `byKey`: the focus came there with a key, not with a click. */
function belongsToFocus(key: string, focus: Element | null, byKey: boolean): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!focus) return false;
  if (focus.matches(WRITING)) return true;
  if (key === 'SPACE') return byKey && focus.matches('button, a, summary, input');
  return (key === 'LEFT' || key === 'RIGHT') && !!focus.closest(LISTS);
}

/** The keys that work in all steps. */
export function useDeckKeys() {
  useEffect(() => {
    let byKey = false;
    const focus = (event: FocusEvent) => void (byKey = (event.target as Element).matches(':focus-visible'));
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = nameOf(event);
      const action = ACTIONS[key];
      if (!action || belongsToFocus(key, document.activeElement, byKey) || viewOwns(getState().view, key)) return;
      event.preventDefault();
      if (!event.repeat || key === 'LEFT' || key === 'RIGHT') action();
    };
    addEventListener('focusin', focus);
    addEventListener('keydown', press);
    return () => {
      removeEventListener('focusin', focus);
      removeEventListener('keydown', press);
    };
  }, []);
}
