import { IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState } from 'react';
import './Help.css';
import { useStore, VIEWS, type View } from './store';

export interface KeyHint {
  /** Names of keys, separated by a comma: "Space", "Left, Right", "Shift Up", "Enter", "Delete", "A". */
  keys: string;
  text: string;
}

const EVERYWHERE: KeyHint[] = [
  { keys: 'Space', text: 'Play or stop the track in the deck' },
  { keys: 'Left, Right', text: 'Go 4 bars back or forward' },
  { keys: 'S', text: 'Play the drop of a random track' },
  { keys: '1, 2, 3, 4, 5', text: 'Go to a step' },
  { keys: '?', text: 'Show this list' },
];

const hints = new Map<View, KeyHint[]>();
const names = (keys: string) => keys.split(',').map((key) => key.trim());

/** Tell the help which keys a view uses. While the view is open, these keys belong to the view, not to the deck. */
export function registerKeys(view: View, list: KeyHint[]) {
  hints.set(view, list);
}

export const viewOwns = (view: View, key: string) =>
  (hints.get(view) ?? []).some((hint) => names(hint.keys).some((name) => name.toLowerCase() === key.toLowerCase()));

export const openHelp = () => dispatchEvent(new Event('musicky:help'));

/** All keys of the app, in a dialog. */
export function Help() {
  const dialog = useRef<HTMLDialogElement>(null);
  const view = useStore((s) => s.view);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    addEventListener('musicky:help', show);
    return () => removeEventListener('musicky:help', show);
  }, []);
  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);
  if (!open) return null;
  const close = () => dialog.current?.close();
  const others = VIEWS.filter((v) => v !== view);
  return (
    <dialog ref={dialog} className="help" aria-labelledby="help-title" onClose={() => setOpen(false)} onClick={(e) => e.target === dialog.current && close()}>
      <div className="row">
        <h2 id="help-title">Keys</h2>
        <button className="quiet icon push" aria-label="Close" onClick={close}>
          <IconX size={18} stroke={1.75} />
        </button>
      </div>
      <Keys title="In all steps" list={EVERYWHERE} />
      {[view, ...others].map((v) => hints.has(v) && <Keys key={v} title={`In ${v[0].toUpperCase()}${v.slice(1)}`} list={hints.get(v)!} />)}
    </dialog>
  );
}

function Keys({ title, list }: { title: string; list: KeyHint[] }) {
  return (
    <section>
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
