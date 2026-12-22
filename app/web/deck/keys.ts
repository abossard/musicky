import { useEffect } from 'react';
import { barAt, barLength, barTime, sectionAt } from '../../core/bars';
import { changeGrid, type GridChange } from '../../core/edits';
import { inScope } from '../../core/session';
import { LABELS, type Track } from '../../core/types';
import { hasKeyFocus } from '../focus';
import { openHelp, viewOwns } from '../Help';
import { player } from '../player';
import { getState, goTo, load, VIEWS, type State } from '../store';
import { bringBack, bringSectionBack, changeSection, setGrid } from './edit';
import { editing, openOf, type Clicks } from './editing';
import { barStartsAt, fromVirtualDj } from './grids';
import { positionOf } from './position';

const NAMES: Record<string, string> = { ' ': 'Space', ArrowLeft: 'Left', ArrowRight: 'Right', ArrowUp: 'Up', ArrowDown: 'Down' };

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

/* What is open in the deck */

/** Check has its own picture, and two songs in focus in Build have the place of the deck. Then there is no track to change. */
export const showsTrack = ({ view, change }: Pick<State, 'view' | 'change'>) => view !== 'check' && !(view === 'build' && change);

export function openSection() {
  const track = current();
  if (track && showsTrack(getState())) editing.open({ is: 'section', section: sectionUnder(track) });
}
export const openGrid = () => void (current() && showsTrack(getState()) && editing.open({ is: 'grid', clicks: 'shown' }));

const sectionUnder = (track: Track) => track.sections.indexOf(sectionAt(track.sections, barAt(track.grid, positionOf(track)) + 1e-6)!);

/** A new section starts at the bar that is nearest to the playhead. It has the frame, so the next key can name it. */
export function splitHere(track: Track) {
  const bar = Math.round(barAt(track.grid, positionOf(track)));
  const into = sectionAt(track.sections, bar);
  if (!into || !changeSection(track, { type: 'split', bar, label: into.label })) return;
  editing.open({ is: 'section', section: track.sections.indexOf(into) + 1 });
}

/** The section before it takes its bars. */
export function join(track: Track, section: number) {
  if (section && changeSection(track, { type: 'remove', index: section })) editing.open({ is: 'section', section: section - 1 });
}

function goToSection(track: Track, section: number) {
  if (!track.sections[section]) return;
  editing.open({ is: 'section', section });
  player.seek(track, Math.max(0, barTime(track.grid, track.sections[section].start)));
}

/** The keys while a section has the frame. */
const sectionKeys = (track: Track, section: number): Record<string, () => void> => ({
  ...Object.fromEntries(LABELS.map((label, i) => [String(i + 1), () => changeSection(track, { type: 'name', index: section, label })])),
  S: () => splitHere(track),
  J: () => join(track, section),
  BACKSPACE: () => bringSectionBack(track, section),
  UP: () => goToSection(track, section - 1),
  DOWN: () => goToSection(track, section + 1),
  E: editing.close,
  ENTER: editing.close,
  ESCAPE: editing.close,
});

/** The next grid that clicks. A track without a grid in VirtualDJ has only its own. */
export function nextClicks(track: Track, clicks: Clicks): Clicks {
  if (clicks === 'shown') return track.virtualDjGrid ? 'virtualdj' : 'off';
  return clicks === 'off' ? 'shown' : 'off';
}

/** The keys while the beat grid is open. */
function gridKeys(track: Track, clicks: Clicks): Record<string, () => void> {
  const move = (change: GridChange) => () => void setGrid(track, changeGrid(track.grid, change));
  return {
    LEFT: move({ seconds: -0.001 }),
    RIGHT: move({ seconds: 0.001 }),
    'SHIFT LEFT': move({ seconds: -0.01 }),
    'SHIFT RIGHT': move({ seconds: 0.01 }),
    B: () => setGrid(track, barStartsAt(track.grid, positionOf(track))),
    V: () => track.virtualDjGrid && setGrid(track, fromVirtualDj(track.virtualDjGrid)),
    C: () => editing.open({ is: 'grid', clicks: nextClicks(track, clicks) }),
    BACKSPACE: () => bringBack(track, 'grid'),
    G: editing.close,
    ESCAPE: editing.close,
  };
}

function openKeys(): Record<string, () => void> {
  const [open, track] = [openOf(editing.now()), current()];
  if (!track || open.is === 'closed') return {};
  return open.is === 'grid' ? gridKeys(track, open.clicks) : sectionKeys(track, open.section);
}

const ACTIONS: Record<string, () => void> = {
  SPACE: toggleDeck,
  LEFT: () => jump(-4),
  RIGHT: () => jump(4),
  S: playRandom,
  E: openSection,
  G: openGrid,
  '?': openHelp,
  ...Object.fromEntries(VIEWS.map((view, i) => [String(i + 1), () => goTo(view)])),
};

const WRITING = 'input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]';
const LISTS = '.list, table, [role="listbox"], [role="grid"], [role="radiogroup"]';
/** The deck, and what belongs to it on the screen. A press outside of it closes what is open in the deck, so an open part never takes a key from a view. */
const WITH_DECK = '.deck, .with-deck';
const REPEATS = /LEFT|RIGHT/;

/** Is this key for the thing that has the focus, and not for the deck? */
function belongsToFocus(key: string, focus: Element | null): boolean {
  if (document.querySelector('dialog[open]')) return true;
  if (!focus) return false;
  if (focus.matches(WRITING)) return true;
  if (key === 'SPACE' || key === 'ENTER') return hasKeyFocus(focus);
  return (key === 'LEFT' || key === 'RIGHT') && !!focus.closest(LISTS) && !focus.closest(WITH_DECK);
}

/** The keys that work in all steps. While a part of the deck is open, its keys go first. */
export function useDeckKeys() {
  useEffect(() => {
    const press = (event: KeyboardEvent, action: (key: string) => (() => void) | undefined): boolean => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return false;
      const key = nameOf(event);
      const run = action(key);
      if (!run || belongsToFocus(key, document.activeElement)) return false;
      event.preventDefault();
      if (!event.repeat || REPEATS.test(key)) run();
      return true;
    };
    const first = (event: KeyboardEvent) => press(event, (key) => openKeys()[key]) && event.stopImmediatePropagation();
    const usual = (event: KeyboardEvent) => press(event, (key) => (viewOwns(getState().view, key) ? undefined : ACTIONS[key]));
    const pressOutside = (event: PointerEvent) => !(event.target as Element).closest(WITH_DECK) && editing.close();
    addEventListener('keydown', first, true);
    addEventListener('keydown', usual);
    addEventListener('pointerdown', pressOutside, true);
    return () => {
      removeEventListener('keydown', first, true);
      removeEventListener('keydown', usual);
      removeEventListener('pointerdown', pressOutside, true);
    };
  }, []);
}
