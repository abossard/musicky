import { IconArrowDown, IconArrowUp, IconX } from '@tabler/icons-react';
import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { count } from '../../../core/session';
import type { TrackId } from '../../../core/types';
import { player, usePlaying } from '../../player';
import { act, getState, load, notify, useStore } from '../../store';
import { useMenu, type MenuItem } from './Menu';
import { moveOne, moveToEnd } from './order';
import { PhaseField, PhaseHead, phaseMenu } from './PhaseHead';
import './SetList.css';
import { SetRow } from './SetRow';
import { useRowDrag } from './useRowDrag';
import type { SetEditor } from './useSetEditor';

/** The phase that gets a name now: a new one at a place, or an old one. */
export type Naming = { at: number; from?: string } | null;

interface SetListProps {
  editor: SetEditor;
  naming: Naming;
  setNaming: (naming: Naming) => void;
}

const button = (phase: string) => `[data-head="${CSS.escape(phase)}"] button`;

/** The set in play order. The phases are its parts. */
export function SetList({ editor, naming, setNaming }: SetListProps) {
  const { list, parts, state, choice, active } = editor;
  const byId = useStore((s) => s.byId);
  const playing = usePlaying();
  const [heard, setHeard] = useState<TrackId | null>(null);
  const [menu, openMenu] = useMenu();
  const line = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const { dragged, onPointerDown } = useRowDrag({ list, line, label, together: editor.together, onDrop: editor.drop });

  const heardNow = playing.playing && playing.mode === 'transition' ? heard : null;
  const playingNow = playing.playing && playing.mode === 'track' ? playing.id : null;

  // The deck shows the track that sounds: first the one before the change, then the one after it.
  const inDeck = heardNow && playing.id;
  useEffect(() => {
    if (inDeck) load(inDeck);
  }, [inDeck]);

  const saveName = (text: string) => {
    if (state.phases.includes(text)) {
      notify(`There is a phase with the name “${text}”. Use a different name.`, true);
      return false;
    }
    act(naming?.from ? { type: 'renamePhase', from: naming.from, to: text } : { type: 'addPhase', name: text, at: naming?.at });
    closeField(text);
    return true;
  };
  const closeField = (phase = naming?.from ?? state.phases[0]) => {
    setNaming(null);
    editor.reach(button(phase));
  };

  const openPhaseMenu = (at: HTMLElement, phase: string) =>
    openMenu(
      at,
      phaseMenu(phase, state, {
        rename: () => setNaming({ at: state.phases.indexOf(phase), from: phase }),
        add: () => setNaming({ at: state.phases.indexOf(phase) + 1 }),
        move: (to) => {
          act({ type: 'movePhase', name: phase, to });
          editor.reach(button(phase));
        },
        remove: () => {
          act({ type: 'removePhase', name: phase });
          editor.reach(button(getState().session.state.phases[Math.max(0, state.phases.indexOf(phase) - 1)]));
        },
      }),
    );

  const openRowMenu = (at: HTMLElement, id: TrackId) => {
    const ids = editor.together(id);
    const what = ids.length > 1 ? count(ids.length, 'track') : '';
    const toPhase = (phase: string): MenuItem => ({
      label: ['Move', what, 'to', phase].filter(Boolean).join(' '),
      disabled: ids.every((id) => state.set[editor.ids.indexOf(id)].phase === phase),
      run: () => editor.run((s, moved) => moveToEnd(s, moved, phase), ids),
    });
    openMenu(at, [
      { label: 'Move up', icon: IconArrowUp, disabled: !moveOne(state, ids, -1), run: () => editor.run((s, moved) => moveOne(s, moved, -1), ids) },
      { label: 'Move down', icon: IconArrowDown, disabled: !moveOne(state, ids, 1), run: () => editor.run((s, moved) => moveOne(s, moved, 1), ids) },
      ...state.phases.map(toPhase),
      { label: what ? `Remove ${what}` : 'Remove from the set', icon: IconX, run: () => editor.remove(new Set(ids)) },
    ]);
  };

  const hear = (id: TrackId) => {
    const before = byId.get(state.set[editor.ids.indexOf(id) - 1]?.id);
    const track = byId.get(id);
    if (heardNow === id) player.stop();
    else if (before && track) {
      setHeard(id);
      player.playTransition(before, track);
    }
  };

  const onClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const doer = target.closest<HTMLElement>('[data-do]');
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
    const phase = target.closest<HTMLElement>('[data-head]')?.dataset.head;
    if (phase && doer?.dataset.do === 'phase-menu') openPhaseMenu(doer, phase);
    if (!id) return;
    switch (doer?.dataset.do) {
      case 'play': return playingNow === id ? player.stop() : editor.play(id);
      case 'hear': return hear(id);
      case 'menu': return openRowMenu(doer, id);
      case 'remove': return editor.remove(new Set(editor.together(id)));
      default: editor.pick(id, event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'one');
    }
  };
  const onDoubleClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest('button, input')) return;
    const id = target.closest<HTMLElement>('[data-id]')?.dataset.id;
    const phase = target.closest('[data-do="rename"]')?.textContent;
    if (id) editor.play(id);
    if (phase) setNaming({ at: state.phases.indexOf(phase), from: phase });
  };

  /** A press must not select text or move the focus. The click gives the focus to the row with the cursor. */
  const onMouseDown = (event: MouseEvent) => {
    if (!(event.target as HTMLElement).closest('button, input')) event.preventDefault();
  };

  const newPhase = naming && !naming.from && <PhaseField key="new phase field" name="" onSave={saveName} onCancel={closeField} />;
  return (
    <div className="set-list" data-dragging={dragged.length > 0 || undefined}>
      <div ref={list} role="grid" aria-label="Set" aria-multiselectable onClick={onClick} onDoubleClick={onDoubleClick} onMouseDown={onMouseDown} onPointerDown={onPointerDown}>
        {/* One flat list: a row keeps its element, and its focus, when it goes to a different phase. */}
        {parts.flatMap(({ phase, rows, seconds }, i) => [
          naming?.at === i && newPhase,
          naming?.from === phase ? (
            <PhaseField key={`${phase} field`} name={phase} onSave={saveName} onCancel={closeField} />
          ) : (
            <PhaseHead key={`${phase} phase`} phase={phase} tracks={rows.length} seconds={seconds} place={parts.slice(0, i).reduce((n, p) => n + p.rows.length, 0)} />
          ),
          ...rows.map(({ id, track, place }) => (
            <SetRow
              key={id}
              id={id}
              track={track}
              before={byId.get(state.set[place - 1]?.id)}
              place={place}
              phase={phase}
              chosen={choice.chosen.has(id)}
              active={active === id}
              cursor={choice.cursor === id}
              dragged={dragged.includes(id)}
              playing={playingNow === id}
              heard={heardNow === id}
            />
          )),
        ])}
        {naming?.at === parts.length && newPhase}
      </div>
      <div ref={line} className="drop-line" hidden={!dragged.length} />
      <div ref={label} className="drag-label" hidden={!dragged.length}>
        {dragged.length > 1 ? count(dragged.length, 'track') : byId.get(dragged[0])?.title}
      </div>
      {menu}
    </div>
  );
}
