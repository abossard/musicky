import { useEffect, useState } from 'react';
import { Dialog } from './Dialog';
import './Help.css';
import { useStore, VIEWS, type View } from './store';

export interface KeyHint {
  /** Names of keys, separated by a comma: "Space", "Left, Right", "Shift Up", "Enter", "Delete", "A". */
  keys: string;
  text: string;
  /** The view uses the key only at some moments and then stops the event. At all other moments the key has its usual meaning. */
  sometimes?: boolean;
}

const EVERYWHERE: KeyHint[] = [
  { keys: 'Space', text: 'Play or stop the track in the deck' },
  { keys: 'Left, Right', text: 'Go 4 bars back or forward' },
  { keys: 'S', text: 'Play the drop of a random track' },
  { keys: '1, 2, 3, 4, 5', text: 'Go to a step' },
  { keys: 'Cmd Z', text: 'Undo the last change of the session' },
  { keys: 'Shift Cmd Z', text: 'Do it again' },
  { keys: '?', text: 'Show this list' },
];

/** The same as in docs/interaction.md, for a screen without a keyboard. */
const GESTURES = [
  ['Tap a track', 'Play its drop. A second tap stops it.'],
  ['Hold a track', 'Choose it. Hold more tracks to choose them too.'],
  ['One finger on the map', 'Move it'],
  ['Two fingers on the map', 'Zoom in and out'],
  ['Double tap on the map', 'Zoom in on this place'],
  ['Drag a track of the set at its dots', 'Move it to a different place'],
  ['Tap a line between two tracks of the set', 'Hear the change'],
];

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
      <Dialog title="Gestures" onClose={close}>
        <section className="keys">
          <dl>{GESTURES.map(([gesture, text]) => <div key={gesture}><dt>{gesture}</dt><dd className="dim">{text}</dd></div>)}</dl>
        </section>
      </Dialog>
    );
  const others = VIEWS.filter((v) => v !== view);
  return (
    <Dialog title="Keys" onClose={close}>
      <Keys title="In all steps" list={EVERYWHERE} />
      {[view, ...others].map((v) => hints.has(v) && <Keys key={v} title={`In ${v[0].toUpperCase()}${v.slice(1)}`} list={hints.get(v)!} />)}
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
            <dd>{hint.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
