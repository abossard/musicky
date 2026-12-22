import { useEffect } from 'react';
import { barLength } from '../../core/bars';
import { inScope } from '../../core/session';
import { hasKeyFocus } from '../focus';
import { openHelp, viewOwns } from '../Help';
import { player } from '../player';
import { getState, goTo, load, VIEWS } from '../store';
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

/** Go to a different place in the track. While the drops play, go to the drop before or after. */
function jump(bars: number) {
  const { mode, playing } = player.state();
  if (playing && mode === 'drops') return player.skipTo(bars > 0 ? 1 : -1);
  const track = current();
  if (track) player.seek(track, Math.max(0, Math.min(track.duration, positionOf(track) + bars * barLength(track.grid))));
}

function playRandom() {
  const { tracks: all, session, current: loaded } = getState();
  const tracks = all.filter((t) => inScope(t, session.state) && !t.missing && t.id !== loaded);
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

/** Is this key for the thing that has the focus, and not for the deck? */
function belongsToFocus(key: string, focus: Element | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!focus) return false;
  if (focus.matches(WRITING)) return true;
  if (key === 'SPACE') return hasKeyFocus(focus);
  return (key === 'LEFT' || key === 'RIGHT') && !!focus.closest(LISTS);
}

/** The keys that work in all steps. */
export function useDeckKeys() {
  useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const key = nameOf(event);
      const action = ACTIONS[key];
      if (!action || belongsToFocus(key, document.activeElement) || viewOwns(getState().view, key)) return;
      event.preventDefault();
      if (!event.repeat || key === 'LEFT' || key === 'RIGHT') action();
    };
    addEventListener('keydown', press);
    return () => removeEventListener('keydown', press);
  }, []);
}
