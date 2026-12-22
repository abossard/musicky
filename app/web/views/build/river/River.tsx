import { IconFocusCentered } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from 'react';
import type { Graph } from '../../../../core/graph';
import { count } from '../../../../core/session';
import type { SetItem, Track, TrackId } from '../../../../core/types';
import type { KeyHint } from '../../../Help';
import { contentOf } from './content';
import { nextFocus, songIn, type Focus, type FocusEvent } from './focus';
import type { Landing } from './hand';
import './River.css';
import { createStage, type Stage } from './stage';

export { ALL, songIn, type Focus } from './focus';

export interface RiverProps {
  phases: string[];
  set: SetItem[];
  tracks: ReadonlyMap<TrackId, Track>;
  graph: Graph;
  focus: Focus;
  /** The songs that can come after the song in focus: the linked ones and good other ones, the best first. The keys 1 to 9 are in this order. A song can be new, not in the set yet. */
  ways: TrackId[];
  chosen: ReadonlySet<TrackId>;
  /** The energy line of the wish. */
  wish: number[];
  onFocus(focus: Focus): void;
  /** A tap on the song in focus. */
  onOpen(song: TrackId): void;
  /** The person links these songs. The second one can be new. */
  onLink(from: TrackId, to: TrackId): void;
  /** The songs go to this phase and to this place on the route, as in the action `move`. A song that is aside stays aside. */
  onMove(songs: TrackId[], landing: Landing, aside: boolean): void;
  onChoose(songs: TrackId[]): void;
  /** With this, the person can change the energy line in the river. It runs for each step of the drag, and at the end with `isDone`. */
  onWish?(energy: number[], isDone: boolean): void;
  /** What the person can do when the set is empty. */
  children?: ReactNode;
}

export const RIVER_KEYS: KeyHint[] = [
  { keys: 'Left, Right', text: 'Go back or on along the links' },
  { keys: 'Up, Down', text: 'Choose a way out of the song' },
  { keys: 'L', text: 'Link the song with the song under the pointer, or with the chosen way' },
  { keys: 'D', text: 'Go to the next dead end' },
  { keys: 'F', text: 'Show the full river' },
  { keys: 'Escape', text: 'One step back' },
];

const KEYS: Record<string, FocusEvent> = {
  ArrowRight: { type: 'on' }, ArrowLeft: { type: 'back' }, ArrowDown: { type: 'turn', by: 1 }, ArrowUp: { type: 'turn', by: -1 },
  d: { type: 'dead end', by: 1 }, D: { type: 'dead end', by: -1 }, Escape: { type: 'less' },
};

/** The set as a river: time goes to the right, energy goes up, and the route is one strong line. On a phone, time goes down. */
export function River(props: RiverProps) {
  const { phases, set, tracks, graph, focus, ways, chosen, wish, onWish, children } = props;
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const tag = useRef<HTMLDivElement>(null);
  const stage = useRef<Stage | null>(null);
  const content = useMemo(() => contentOf({ phases, set, tracks, graph }), [phases, set, tracks, graph]);

  const travel = (event: FocusEvent) => {
    const next = nextFocus(focus, event, content, ways);
    if (next !== focus) props.onFocus(next);
  };
  // The gestures always use the newest properties.
  const latest = useRef({ ...props, travel });
  useEffect(() => void (latest.current = { ...props, travel }));

  useEffect(() => {
    const made = createStage(canvas.current!, tag.current!, {
      onFocus: (event) => latest.current.travel(event),
      onOpen: (song) => latest.current.onOpen(song),
      onLink: (from, to) => latest.current.onLink(from, to),
      onMove: (songs, landing, aside) => latest.current.onMove(songs, landing, aside),
      onChoose: (songs) => latest.current.onChoose(songs),
      onWish: (energy, isDone) => latest.current.onWish?.(energy, isDone),
    });
    stage.current = made;
    return () => made.dispose();
  }, []);

  const isShaping = !!onWish;
  useEffect(() => stage.current!.show({ phases, set, tracks, graph, focus, ways, chosen, wish, isShaping }), [phases, set, tracks, graph, focus, ways, chosen, wish, isShaping]);

  function link(): boolean {
    const from = songIn(focus);
    const pointed = stage.current!.pointed();
    const to = pointed && pointed !== from ? pointed : focus.is === 'way' ? focus.to : null;
    if (!from || !to) return false;
    if (!graph.link(from, to)) props.onLink(from, to);
    return true;
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return;
    if (target !== document.body && !box.current!.contains(target)) return;
    if (document.querySelector('dialog[open], [role="menu"]')) return;
    const isUsed = event.key === 'Escape' && stage.current!.cancel() ? true
      : /^l$/i.test(event.key) ? link()
      : /^f$/i.test(event.key) ? (stage.current!.showAll(), true)
      : KEYS[event.key] ? (event.key !== 'Escape' || focus.is !== 'all') && (travel(KEYS[event.key]), true)
      : false;
    if (isUsed) event.preventDefault();
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    // Before the keys of the deck.
    addEventListener('keydown', listen, true);
    return () => removeEventListener('keydown', listen, true);
  }, []);

  const ends = content.songs.filter((s) => s.isDeadEnd).length;
  const links = content.lines.filter((l) => l.rating).length;
  return (
    <div className="river" ref={box}>
      <canvas ref={canvas} tabIndex={0} role="img" aria-label={`River with ${count(content.songs.length, 'song')} and ${count(links, 'link')}. The list shows the same songs.`} />
      {!content.songs.length && (
        <div className="river-start">
          <h2>Your river starts here</h2>
          <p>Each song finds its place: the evening goes from phase to phase, and a song with more energy is higher.</p>
          {children}
        </div>
      )}
      <div className="river-tag" ref={tag} hidden />
      {content.songs.length > 0 && (
        <div className="river-tools">
          {ends > 0 && links > 0 && <button className="river-ends" title="Go to the next dead end (D)" onClick={() => travel({ type: 'dead end', by: 1 })}>{count(ends, 'dead end')}</button>}
          <button className="icon" aria-label="Show the full river" title="Show the full river (F)" onClick={() => stage.current!.showAll()}><IconFocusCentered size={18} stroke={1.75} /></button>
        </div>
      )}
      <span className="river-said" role="status">{said(content, focus, ways)}</span>
    </div>
  );
}

/** The focus in words, for a person who does not see the picture. */
function said({ byId, lines }: ReturnType<typeof contentOf>, focus: Focus, ways: TrackId[]): string {
  if (focus.is === 'all') return '';
  const song = byId.get(songIn(focus)!);
  if (!song) return '';
  if (focus.is === 'way') return `${song.title} into ${byId.get(focus.to)?.title ?? 'a new song'}`;
  const out = lines.filter((l) => l.rating && l.from === song.id).length;
  const into = lines.filter((l) => l.rating && l.to === song.id).length;
  return `${song.title}: ${count(out, 'way')} out, ${count(into, 'way')} in, ${count(ways.length, 'song')} can come next`;
}
