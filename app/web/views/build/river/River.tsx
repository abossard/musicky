import { IconFocusCentered } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useMemo, useRef, type ReactNode } from 'react';
import type { Graph } from '../../../../core/graph';
import type { SetItem, Track, TrackId } from '../../../../core/types';
import { isForView } from '../../../focus';
import type { KeyHint } from '../../../Help';
import { contentOf } from './content';
import { nextFocus, songIn, type Focus, type FocusEvent } from './focus';
import type { Landing } from './hand';
import './River.css';
import { createStage, type Stage } from './stage';
import { m } from '../../../words';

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
  /** What the person can do when the set is empty. */
  children?: ReactNode;
}

export const RIVER_KEYS: KeyHint[] = [
  { keys: 'Left, Right', text: m.build_key_flow_along },
  { keys: 'Up, Down', text: m.build_key_flow_next },
  { keys: 'L', text: m.build_key_flow_link },
  { keys: 'D', text: m.build_key_flow_no_next },
  { keys: 'A', text: m.build_key_list_crate },
  { keys: 'Delete', text: m.build_key_list_remove },
  { keys: 'F', text: m.build_full_flow },
  { keys: 'Escape', text: m.build_key_flow_back },
];

const KEYS: Record<string, FocusEvent> = {
  ArrowRight: { type: 'on' }, ArrowLeft: { type: 'back' }, ArrowDown: { type: 'turn', by: 1 }, ArrowUp: { type: 'turn', by: -1 },
  d: { type: 'dead end', by: 1 }, D: { type: 'dead end', by: -1 }, Escape: { type: 'less' },
};

/** The set as a river: time goes to the right, energy goes up, and the route is one strong line. On a phone, time goes down. */
export function River(props: RiverProps) {
  const { phases, set, tracks, graph, focus, ways, chosen, wish, children } = props;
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
    });
    stage.current = made;
    return () => made.dispose();
  }, []);

  useEffect(() => stage.current!.show({ phases, set, tracks, graph, focus, ways, chosen, wish }), [phases, set, tracks, graph, focus, ways, chosen, wish]);

  function link(): boolean {
    const from = songIn(focus);
    const pointed = stage.current!.pointed();
    const to = pointed && pointed !== from ? pointed : focus.is === 'way' ? focus.to : null;
    if (!from || !to) return false;
    if (!graph.link(from, to)) props.onLink(from, to);
    return true;
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    // After a click on a button, the keys are for the river again.
    if (!isForView(event) || (event.target as Element).closest('[role="listbox"], [role="grid"], [role="radiogroup"]')) return;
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

  const links = content.lines.filter((l) => l.rating).length;
  return (
    <div className="river">
      <canvas ref={canvas} role="img" aria-label={m.build_flow_picture({ tracks: content.songs.length, links })} />
      {!content.songs.length && (
        <div className="river-start">
          <h2>{m.build_flow_start()}</h2>
          <p>{m.build_flow_start_intro()}</p>
          {children}
        </div>
      )}
      <div className="river-tag" ref={tag} hidden />
      {chosen.size > 0 && <span className="river-chosen">{m.explore_selected_count({ count: chosen.size })}</span>}
      {content.songs.length > 0 && (
        <button className="quiet river-full" aria-label={m.build_full_flow()} title={m.build_full_flow_title()} onClick={() => stage.current!.showAll()}><IconFocusCentered size={18} stroke={1.75} /></button>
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
  if (focus.is === 'way') {
    const to = byId.get(focus.to);
    return to ? m.build_pair({ from: song.title, to: to.title }) : m.build_into_new_track({ from: song.title });
  }
  const out = lines.filter((l) => l.rating && l.from === song.id).length;
  const into = lines.filter((l) => l.rating && l.to === song.id).length;
  return m.build_focus_summary({ title: song.title, out, into, next: ways.length });
}
