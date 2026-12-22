import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Action, SessionState, TrackId } from '../../../core/types';
import { focusIsFree } from '../../focus';
import { registerKeys } from '../../Help';
import { player } from '../../player';
import { act, getState, load, useStore } from '../../store';
import { afterRemoval, extend, keepPresent, only, step, toggle, type Choice } from './choice';
import { moveOne, moveTo, moveToPhase, parts, type Place } from './order';

registerKeys('build', [
  { keys: 'Up, Down', text: 'Go to the track before or after' },
  { keys: 'Shift Up, Shift Down', text: 'Choose more tracks' },
  { keys: 'Cmd A', text: 'Choose all tracks' },
  { keys: 'Cmd Up, Cmd Down', text: 'Move the chosen tracks' },
  { keys: 'Cmd Left, Cmd Right', text: 'Move the chosen tracks to the phase before or after' },
  { keys: 'Enter', text: 'Play the track from the drop' },
  { keys: 'Delete', text: 'Remove the chosen tracks from the set' },
  { keys: 'Esc', text: 'Choose only one track' },
]);

export type Pick = 'one' | 'range' | 'toggle';

const rowOf = (id: TrackId) => `[data-id="${CSS.escape(id)}"]`;

/** All work on the set: what is chosen, how it moves, and where the focus is after that. `list` is the element with the rows. */
export function useSetEditor() {
  const list = useRef<HTMLDivElement>(null);
  const state = useStore((s) => s.session.state);
  const byId = useStore((s) => s.byId);
  const setParts = useMemo(() => parts(state, byId), [state, byId]);
  const ids = useMemo(() => state.set.map((s) => s.id), [state.set]);
  const [wanted, setWanted] = useState<Choice>(() => {
    // Musicky starts with the first track in the deck. The person did not choose it, and the work goes on at the end of the set.
    const { current, session } = getState();
    return only(session.state.set.slice(1).some((s) => s.id === current) ? current : null);
  });
  const choice = useMemo(() => keepPresent(wanted, ids), [wanted, ids]);
  const reach = useReach(list, choice.cursor ? rowOf(choice.cursor) : '[data-id]');

  const select = (next: Choice) => {
    setWanted(next);
    if (next.cursor) load(next.cursor);
  };
  const choose = (next: Choice) => {
    select(next);
    if (next.cursor) reach(rowOf(next.cursor));
  };
  const run = (change: (state: SessionState, ids: TrackId[]) => Action | null, moved = [...choice.chosen]) => {
    const action = change(getState().session.state, moved);
    if (action) act(action);
    const cursor = choice.cursor && moved.includes(choice.cursor) ? choice.cursor : moved[0];
    if (cursor) choose({ cursor, anchor: cursor, chosen: new Set(moved) });
  };
  const remove = (removed = choice.chosen) => {
    if (!removed.size) return;
    const next = afterRemoval(ids, removed);
    act({ type: 'remove', ids: [...removed] });
    choose(only(next));
  };
  const play = (id: TrackId) => {
    const track = byId.get(id);
    if (!track) return;
    choose(choice.chosen.has(id) ? { ...choice, cursor: id } : only(id));
    player.play(track);
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const here = target === document.body || list.current?.contains(target);
    if (!here || event.defaultPrevented || event.altKey || target.matches('input')) return;
    const command = commandFor(event, target.matches('button'));
    if (!command) return;
    event.preventDefault();
    command();
  });
  const commandFor = ({ key, metaKey, ctrlKey, shiftKey }: KeyboardEvent, onButton: boolean): (() => void) | undefined => {
    const withCommand = metaKey || ctrlKey;
    const upDown = ({ ArrowUp: -1, ArrowDown: 1 } as const)[key];
    const leftRight = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[key];
    if (upDown) return withCommand ? () => run((s, chosen) => moveOne(s, chosen, upDown)) : () => choose(step(choice, ids, upDown, shiftKey));
    if (leftRight && withCommand) return () => run((s, chosen) => moveToPhase(s, chosen, leftRight));
    if (withCommand) return key === 'a' ? () => choose({ cursor: choice.cursor ?? ids[0], anchor: ids[0], chosen: new Set(ids) }) : undefined;
    if (key === 'Enter' && !onButton && choice.cursor) return () => play(choice.cursor!);
    if (key === 'Delete' || key === 'Backspace') return () => remove();
    if (key === 'Escape' && choice.chosen.size > 1) return () => choose(only(choice.cursor));
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  return {
    list,
    state,
    parts: setParts,
    ids,
    choice,
    /** The row that the Tab key reaches. */
    active: choice.cursor ?? ids[0],
    /** The tracks that move together with this one. */
    together: (id: TrackId) => (choice.chosen.has(id) ? ids.filter((x) => choice.chosen.has(x)) : [id]),
    chooseNone: () => setWanted(only(null)),
    pick: (id: TrackId, how: Pick = 'one') => choose(how === 'range' ? extend(choice, ids, id) : how === 'toggle' ? toggle(choice, id) : only(id)),
    /** Choose a track from outside of the list, and bring it to the middle. The focus stays where it is. */
    show: (id: TrackId, scroll = true) => {
      select(only(id));
      if (scroll) reach(rowOf(id), false, 'center');
    },
    drop: (moved: TrackId[], place: Place) => run((s, chosen) => moveTo(s, chosen, place), moved),
    run,
    remove,
    play,
    /** Bring an element of the list into view after the next render. */
    reach,
  };
}

export type SetEditor = ReturnType<typeof useSetEditor>;

/**
 * Focus and scroll after a render. When the element with the focus disappears, the focus goes to `home`,
 * so that the keys always continue to work.
 */
function useReach(list: React.RefObject<HTMLElement | null>, home: string) {
  const wanted = useRef<{ selector: string; focus: boolean; block: ScrollLogicalPosition } | null>(null);
  const inside = useRef(false);
  const [, again] = useState(0);

  useEffect(() => {
    const box = list.current!;
    if (focusIsFree()) box.querySelector<HTMLElement>('[role=row][tabindex="0"]')?.focus({ preventScroll: true });
    const enter = () => void (inside.current = true);
    const leave = (event: FocusEvent) => void (inside.current = !(event.target as HTMLElement).isConnected || box.contains(event.relatedTarget as Node));
    inside.current = box.contains(document.activeElement);
    box.addEventListener('focusin', enter);
    box.addEventListener('focusout', leave);
    return () => {
      box.removeEventListener('focusin', enter);
      box.removeEventListener('focusout', leave);
    };
  }, [list]);

  useLayoutEffect(() => {
    const lost = inside.current && document.activeElement === document.body;
    const { selector, focus, block } = wanted.current ?? { selector: home, focus: lost, block: 'nearest' as const };
    if (!wanted.current && !lost) return;
    wanted.current = null;
    const element = list.current?.querySelector<HTMLElement>(selector);
    if (focus) element?.focus({ preventScroll: true });
    element?.scrollIntoView({ block });
  });

  return (selector: string, focus = true, block: ScrollLogicalPosition = 'nearest') => {
    wanted.current = { selector, focus, block };
    again((n) => n + 1);
  };
}
