import { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import './Help.css';
import { useStore, VIEWS, type View } from './store';
import { STAGES } from './Stages';
import { m } from './words';

export interface KeyHint {
  /** Names of keys, separated by a comma: "Space", "Left, Right", "Shift Up", "Enter", "Delete", "A". */
  keys: string;
  text: () => string;
  /** The view uses the key only at some moments and then stops the event. At all other moments the key has its usual meaning. */
  sometimes?: boolean;
}

const EVERYWHERE: KeyHint[] = [
  { keys: 'Space', text: m.app_key_play },
  { keys: 'Left, Right', text: m.app_key_jump },
  { keys: 'S', text: m.app_key_random },
  { keys: 'E', text: m.app_key_section },
  { keys: 'G', text: m.app_key_grid },
  { keys: 'O', text: m.app_key_sources },
  { keys: '1, 2, 3, 4, 5', text: m.app_key_step },
  { keys: 'Cmd Z', text: m.app_key_undo },
  { keys: 'Shift Cmd Z', text: m.app_key_redo },
  { keys: '?', text: m.app_key_help },
];

/** These keys go first while the person changes something in the deck. A press outside the deck ends it. */
const IN_DECK: { title: () => string; list: KeyHint[] }[] = [
  {
    title: m.app_keys_section,
    list: [
      { keys: '1, 2, 3, 4, 5', text: m.app_key_label },
      { keys: 'Y', text: m.deck_confirm_title },
      { keys: 'S', text: m.app_key_split },
      { keys: 'J', text: m.app_key_join },
      { keys: 'Backspace', text: m.app_key_restore_section },
      { keys: 'Up, Down', text: m.app_key_move_section },
      { keys: 'Escape', text: m.app_key_end },
    ],
  },
  {
    title: m.app_keys_grid,
    list: [
      { keys: 'Left, Right', text: m.app_key_nudge },
      { keys: 'Shift Left, Shift Right', text: m.app_key_nudge_more },
      { keys: 'B', text: m.app_key_bar_one },
      { keys: 'V', text: m.app_key_virtualdj },
      { keys: 'C', text: m.app_key_clicks },
      { keys: 'Backspace', text: m.app_key_restore },
      { keys: 'Escape', text: m.app_key_close_grid },
    ],
  },
];

/** The same as in docs/interaction.md, for a screen without a keyboard. */
const GESTURES = [
  [m.app_gesture_tap_track, m.app_does_tap_track],
  [m.app_gesture_hold_track, m.app_does_hold_track],
  [m.app_gesture_tap_tag, m.app_does_tap_tag],
  [m.app_gesture_hold_tag, m.app_does_hold_tag],
  [m.app_gesture_hold_row, m.app_does_hold_row],
  [m.app_gesture_hold_filter, m.app_does_hold_filter],
  [m.app_gesture_one_finger_map, m.app_does_one_finger_map],
  [m.app_gesture_two_fingers_map, m.app_does_two_fingers_map],
  [m.app_gesture_double_tap_map, m.app_does_double_tap_map],
  [m.app_gesture_tap_section, m.app_does_tap_section],
  [m.app_gesture_hold_section, m.app_does_hold_section],
  [m.app_gesture_one_finger_track, m.app_does_one_finger_track],
  [m.app_gesture_drag_dots, m.app_does_drag_dots],
  [m.app_gesture_tap_transition, m.app_does_tap_transition],
  [m.app_gesture_drag_transition, m.app_does_drag_transition],
  [m.app_gesture_drag_curve, m.app_does_drag_curve],
  [m.app_gesture_link_tracks, m.app_does_link_tracks],
  [m.app_gesture_move_track, m.app_does_move_track],
  [m.app_gesture_drag_set, m.app_does_drag_set],
] as const;

const hints = new Map<View, KeyHint[]>();
const names = (keys: string) => keys.split(',').map((key) => key.trim());

/** Tell the help which keys a view uses. While the view is open, these keys belong to the view, not to the deck. */
export function registerKeys(view: View, list: KeyHint[]) {
  hints.set(view, list);
}

export const viewOwns = (view: View, key: string) =>
  (hints.get(view) ?? []).some((hint) => !hint.sometimes && names(hint.keys).some((name) => name.toLowerCase() === key.toLowerCase()));

export const openHelp = () => dispatchEvent(new Event('musicky:help'));

/** All keys of the app, in a dialog. */
export function Help() {
  const view = useStore((s) => s.view);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    addEventListener('musicky:help', show);
    return () => removeEventListener('musicky:help', show);
  }, []);
  if (!open) return null;
  const close = () => setOpen(false);
  if (matchMedia('(hover: none)').matches)
    return (
      <Dialog title={m.app_gestures()} onClose={close}>
        <section className="keys">
          <dl>{GESTURES.map(([gesture, does], i) => <div key={i}><dt>{gesture()}</dt><dd className="dim">{does()}</dd></div>)}</dl>
        </section>
      </Dialog>
    );
  const others = VIEWS.filter((v) => v !== view);
  return (
    <Dialog title={m.app_keys()} onClose={close}>
      <Keys title={m.app_keys_everywhere()} list={EVERYWHERE} />
      {IN_DECK.map(({ title, list }) => <Keys key={title()} title={title()} list={list} />)}
      {[view, ...others].map((v) => hints.has(v) && <Keys key={v} title={m.app_keys_in({ step: STAGES[v].name() })} list={hints.get(v)!} />)}
    </Dialog>
  );
}

function Keys({ title, list }: { title: string; list: KeyHint[] }) {
  return (
    <section className="keys">
      <h3>{title}</h3>
      <dl>
        {list.map((hint) => (
          <div key={hint.keys}>
            <dt>{names(hint.keys).map((name) => <kbd key={name}>{name}</kbd>)}</dt>
            <dd>{hint.text()}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
