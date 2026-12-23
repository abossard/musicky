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
  { keys: 'E', text: 'Change the section at the playhead' },
  { keys: 'G', text: 'Change the beat grid' },
  { keys: 'O', text: 'See who decides the sections and the beat grid' },
  { keys: '1, 2, 3, 4, 5', text: 'Go to a step' },
  { keys: 'Cmd Z', text: 'Undo the last change of the session' },
  { keys: 'Shift Cmd Z', text: 'Do it again' },
  { keys: '?', text: 'Show this list' },
];

/** These keys go first while the person changes something in the deck. A press outside the deck ends it. */
const IN_DECK: { title: string; list: KeyHint[] }[] = [
  {
    title: 'While a section has a frame in the deck',
    list: [
      { keys: '1, 2, 3, 4, 5', text: 'Name it intro, buildup, drop, breakdown or outro' },
      { keys: 'Y', text: 'It is right. Go to the next section' },
      { keys: 'S', text: 'Split it at the playhead' },
      { keys: 'J', text: 'Join it with the section before' },
      { keys: 'Backspace', text: 'Bring back the original of this section' },
      { keys: 'Up, Down', text: 'Go to the section before or after' },
      { keys: 'Escape', text: 'End the change' },
    ],
  },
  {
    title: 'While the beat grid is open',
    list: [
      { keys: 'Left, Right', text: 'Move all beats 1 ms earlier or later' },
      { keys: 'Shift Left, Shift Right', text: 'Move all beats by 10 ms' },
      { keys: 'B', text: 'Bar 1 is at the playhead' },
      { keys: 'V', text: 'Use the beat grid of VirtualDJ' },
      { keys: 'C', text: 'Hear the clicks of Musicky, of VirtualDJ, or none' },
      { keys: 'Backspace', text: 'Bring back the original' },
      { keys: 'Escape', text: 'Close the beat grid' },
    ],
  },
];

/** The same as in docs/interaction.md, for a screen without a keyboard. */
const GESTURES = [
  ['Tap a track', 'Play its drop. A second tap stops it.'],
  ['Hold a track', 'Choose it. Hold more tracks to choose them too.'],
  ['Tap a word in the tag pad', 'Give it to the track, or take it away'],
  ['Hold a word in the tag pad', 'Rename it, clear its place, or remove it'],
  ['Hold the name of a row in the tag pad', 'Rename the row'],
  ['Hold a word in the filters', 'Show the tracks without it'],
  ['One finger on the map', 'Move it'],
  ['Two fingers on the map', 'Zoom in and out'],
  ['Double tap on the map', 'Zoom in on this place'],
  ['Tap the name of a section in the deck', 'Change its name, split it, or join it'],
  ['Hold the start of a section, then move it', 'The section starts at a different bar'],
  ['One finger on the full track in the deck', 'Move the playhead'],
  ['Drag a track of the set at its dots', 'Move it to a different place'],
  ['Tap a line between two tracks of the set', 'Hear the change'],
  ['Drag an end of a change, or hold a song in it and drag', 'Move the bars where one song goes into the other one'],
  ['Drag a point of the yellow line', 'Say how much energy you want. The route follows.'],
  ['Hold a song in the river, then move it to a song', 'Link the two songs'],
  ['Hold a song in the river, then move it to a free place', 'Move it to a different time'],
  ['Hold the route, then move it to a song', 'The route goes through this song'],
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
      {IN_DECK.map((part) => <Keys key={part.title} {...part} />)}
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
