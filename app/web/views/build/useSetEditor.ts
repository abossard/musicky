import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import type { Action, SessionState, TrackId } from '../../../core/types';
import { hasKeyFocus } from '../../focus';
import type { KeyHint } from '../../Help';
import { player } from '../../player';
import { act, getState, useStore } from '../../store';
import { afterRemoval, extend, keepPresent, only, step, toggle, type Choice } from './choice';
import { moveOne, moveTo, moveToPhase, onRoute, type Place } from './order';
import { useReach } from './useReach';
import { useSetSound } from './useSetSound';
import { focusOn, useWork } from './work';

export const LIST_KEYS: KeyHint[] = [
  { keys: 'Up, Down', text: 'Go to the track before or after. It plays if a track plays now.' },
  { keys: 'Shift Up, Shift Down', text: 'Choose more tracks' },
  { keys: 'Cmd A', text: 'Choose all tracks' },
  { keys: 'Cmd Up, Cmd Down', text: 'Move the chosen tracks' },
  { keys: 'Cmd Left, Cmd Right', text: 'Move the chosen tracks to the phase before or after' },
  { keys: 'Enter', text: 'Hear the change into the track', sometimes: true },
  { keys: 'A', text: 'Take the chosen tracks off the route' },
  { keys: 'Delete', text: 'Remove the chosen tracks from the set' },
  { keys: 'Esc', text: 'Choose only one track' },
];

export type Pick = 'one' | 'range' | 'toggle';

const rowOf = (id: TrackId) => `[data-id="${CSS.escape(id)}"]`;

/** All work on the set: what is chosen, how it moves, and where the focus is after that. `list` is the element with the rows. */
export function useSetEditor() {
  const list = useRef<HTMLDivElement>(null);
  const present = useStore((s) => s.session.state);
  const state = useMemo(() => onRoute(present), [present]);
  const byId = useStore((s) => s.byId);
  const ids = useMemo(() => state.set.map((s) => s.id), [state.set]);
  const song = useWork((w) => w.song);
  const [wanted, setWanted] = useState<Choice>(() => only(song));
  // The river, the ways and the search move the focus too. Then only this song is chosen.
  const choice = useMemo(() => keepPresent(wanted.cursor === song ? wanted : only(song), ids), [wanted, song, ids]);
  const reach = useReach(list, choice.cursor ? rowOf(choice.cursor) : '[data-id]');
  const sound = useSetSound(byId);
  // The ways, the changes to hear and the live mode go to a different song, and the list follows.
  useEffect(() => {
    if (song && song !== wanted.cursor) reach(rowOf(song), false, 'center');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [song]);
  const hear = (id: TrackId) => sound.hear(id, ids[ids.indexOf(id) - 1]);

  /** `next` starts the sound of the new track when a different track sounds now. */
  const choose = (choice: Choice, next?: (id: TrackId) => void) => {
    setWanted(choice);
    focusOn(choice.cursor);
    if (!choice.cursor) return;
    sound.follow(choice.cursor, next);
    reach(rowOf(choice.cursor));
  };
  const run = (change: (state: SessionState, ids: TrackId[]) => Action | null, moved: TrackId[]) => {
    const action = change(onRoute(getState().session.state), moved);
    if (action) act(action);
    const cursor = choice.cursor && moved.includes(choice.cursor) ? choice.cursor : moved[0];
    if (cursor) choose({ cursor, anchor: cursor, chosen: new Set(moved) });
  };
  const leave = (gone: ReadonlySet<TrackId>, action: Action) => {
    if (!gone.size) return;
    const next = afterRemoval(ids, gone);
    act(action);
    choose(only(next), gone.has(player.state().id ?? '') ? sound.play : undefined);
  };
  const remove = (gone: ReadonlySet<TrackId>) => leave(gone, { type: 'remove', ids: [...gone] });
  const takeOff = (gone: ReadonlySet<TrackId>) => leave(gone, { type: 'aside', ids: [...gone], aside: true });

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const inside = list.current?.contains(target);
    // After a click on a button, such as "List", the keys are for the set.
    const isFree = target === document.body || (target.matches('button') && !hasKeyFocus(target));
    if (!(inside || isFree) || event.defaultPrevented || event.altKey || target.matches('input')) return;
    // Before the first choice, the first row has the focus.
    const command = commandFor(event, target.matches('button'), inside && !choice.cursor ? only(ids[0] ?? null) : choice);
    if (!command) return;
    event.preventDefault();
    command();
  });
  const commandFor = ({ key, metaKey, ctrlKey, shiftKey }: KeyboardEvent, onButton: boolean, from: Choice): (() => void) | undefined => {
    const withCommand = metaKey || ctrlKey;
    const upDown = ({ ArrowUp: -1, ArrowDown: 1 } as const)[key];
    const leftRight = ({ ArrowLeft: -1, ArrowRight: 1 } as const)[key];
    if (upDown) return withCommand ? () => run((s, moved) => moveOne(s, moved, upDown), [...from.chosen]) : () => choose(step(from, ids, upDown, shiftKey), player.state().mode === 'transition' ? hear : sound.play);
    if (leftRight && withCommand) return () => run((s, moved) => moveToPhase(s, moved, leftRight), [...from.chosen]);
    if (withCommand) return key === 'a' ? () => choose({ cursor: from.cursor ?? ids[0], anchor: ids[0], chosen: new Set(ids) }) : undefined;
    if (key === 'Enter' && !onButton && from.cursor) return () => hear(from.cursor!);
    if (key === 'a' && from.chosen.size) return () => takeOff(from.chosen);
    if (key === 'Delete' || key === 'Backspace') return () => remove(from.chosen);
    if (key === 'Escape' && from.chosen.size > 1) return () => choose(only(from.cursor));
  };
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  return {
    list,
    state,
    ids,
    choice,
    /** The row that the Tab key reaches. */
    active: choice.cursor ?? ids[0],
    /** The tracks that move together with this one. */
    together: (id: TrackId) => (choice.chosen.has(id) ? ids.filter((x) => choice.chosen.has(x)) : [id]),
    /** One track plays its drop, or stops. */
    pick: (id: TrackId, how: Pick) => {
      if (how !== 'one') return choose(how === 'range' ? extend(choice, ids, id) : toggle(choice, id));
      choose(only(id));
      sound.playOrStop(id);
    },
    /** Choose a track from outside of the list, and bring it to the middle. The focus stays where it is. */
    show: (id: TrackId) => {
      choose(only(id));
      sound.follow(id);
      reach(rowOf(id), false, 'center');
    },
    drop: (moved: TrackId[], place: Place) => run((s, chosen) => moveTo(s, chosen, place), moved),
    run,
    remove,
    takeOff,
    sound,
    hear,
    /** Bring an element of the list into view after the next render. */
    reach,
  };
}

export type SetEditor = ReturnType<typeof useSetEditor>;
