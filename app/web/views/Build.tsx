import { IconArrowsSort, IconClipboardText, IconDots, IconPlus, IconTrash, IconWand } from '@tabler/icons-react';
import { useState } from 'react';
import { clock } from '../../core/bars';
import { count } from '../../core/session';
import type { TrackId } from '../../core/types';
import { Dialog } from '../Dialog';
import { attempt, notify } from '../notice';
import { act, getState, useStore } from '../store';
import './Build.css';
import { changesToCheck, inGoodOrder } from './build/arrange';
import { Curve } from './build/Curve';
import { DraftForm } from './build/DraftForm';
import { EmptySet } from './build/EmptySet';
import { useMenu } from './build/Menu';
import { NextTracks } from './build/NextTracks';
import { onRoute, trackList } from './build/order';
import { SetList, type Naming } from './build/SetList';
import { useSetEditor } from './build/useSetEditor';

export function Build() {
  const empty = useStore((s) => !s.session.state.set.length);
  return empty ? <EmptySet /> : <SetWork />;
}

async function copyList() {
  const { session, byId } = getState();
  await navigator.clipboard.writeText(trackList(session.name, onRoute(session.state), byId));
  notify('The track list is in the clipboard.');
}

function putInGoodOrder() {
  const { session: { state }, byId } = getState();
  const present = onRoute(state).set;
  const set = inGoodOrder(onRoute(state), byId);
  act({ type: 'replaceSet', set: [...set, ...state.set.filter((s) => s.aside)] });
  notify(`${count(changesToCheck(set, byId), 'change')} to check in the new order. It was ${changesToCheck(present, byId)}.`);
}

/** The order gets its own button when this part of the changes needs a check. */
const MANY = 1 / 3;

function SetWork() {
  const editor = useSetEditor();
  const byId = useStore((s) => s.byId);
  const [naming, setNaming] = useState<Naming>(null);
  const [drafting, setDrafting] = useState(false);
  /** On a small screen, one of the two parts shows at a time. */
  const [side, setSide] = useState<'set' | 'next'>('set');
  const [menu, openMenu] = useMenu();
  const { parts, ids, choice, state } = editor;

  const rows = parts.flatMap((p) => p.rows);
  const counted = choice.chosen.size > 1 ? rows.filter((r) => choice.chosen.has(r.id)) : rows;
  const seconds = counted.reduce((sum, r) => sum + (r.track?.duration ?? 0), 0);
  const at = choice.cursor ? ids.indexOf(choice.cursor) : ids.length - 1;
  // A track that left the library tells nothing about its sound.
  const after = rows.slice(0, at + 1).findLast((r) => r.track)?.track;
  const isRough = ids.length > 3 && changesToCheck(state.set, byId) / (ids.length - 1) > MANY;

  const insert = (id: TrackId) => {
    act({ type: 'add', ids: [id], at: at + 1 });
    editor.show(id);
    if (side === 'next') notify(`Track ${at + 2} of the set: ${byId.get(id)?.title}`);
  };

  return (
    <div className="view two build" data-side={side}>
      <div className="segments build-sides" role="group" aria-label="Part of this step">
        <button aria-pressed={side === 'set'} onClick={() => { setSide('set'); if (choice.cursor) editor.show(choice.cursor); }}>Set</button>
        <button aria-pressed={side === 'next'} onClick={() => setSide('next')}>Next tracks</button>
      </div>
      <section className="build-set" aria-labelledby="set-title">
        <div className="build-head">
          <h2 id="set-title">Set</h2>
          <span className="dim" role="status">
            {count(counted.length, 'track')}{counted !== rows && ' chosen'}, {clock(seconds)}
          </span>
          <span className="push" />
          {isRough && <button className="build-order" onClick={putInGoodOrder}><IconArrowsSort size={18} stroke={1.75} />Put in a good order</button>}
          <button
            className="quiet icon"
            aria-haspopup="menu"
            aria-label="More for this set"
            title="More for this set"
            onClick={(event) =>
              openMenu(event.currentTarget, [
                { label: 'Put in a good order', icon: IconArrowsSort, disabled: ids.length < 3, run: putInGoodOrder },
                { label: 'Draft a new set', icon: IconWand, run: () => setDrafting(true) },
                { label: 'Copy the track list', icon: IconClipboardText, run: () => void attempt(copyList) },
                { label: 'Add a phase', icon: IconPlus, run: () => setNaming({ at: state.phases.length }) },
                { label: 'Remove all tracks', icon: IconTrash, run: () => act({ type: 'replaceSet', set: [] }) },
              ])
            }
          >
            <IconDots size={18} stroke={1.75} />
          </button>
        </div>
        <Curve
          parts={parts}
          present={choice.cursor}
          onTrack={(id) => {
            editor.show(id);
            editor.sound.playOrStop(id);
          }}
          onPhase={(phase) => editor.reach(`[data-head="${CSS.escape(phase)}"]`, false, 'start')}
        />
        <div className="build-list scroll">
          <SetList editor={editor} naming={naming} setNaming={setNaming} />
        </div>
      </section>
      {after && <NextTracks after={after} sound={editor.sound} onInsert={insert} />}
      {menu}
      {drafting && (
        <Dialog title="Draft a new set" onClose={() => setDrafting(false)}>
          <div className="stack">
            <p>
              The new set replaces the {count(ids.length, 'track')} that you have now. To go back, use Undo.
            </p>
            <DraftForm
              onDone={() => {
                editor.chooseNone();
                setDrafting(false);
              }}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}
