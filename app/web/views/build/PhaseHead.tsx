import { IconArrowDown, IconArrowUp, IconDots, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { memo, useRef } from 'react';
import { count } from '../../../core/session';
import type { SessionState } from '../../../core/types';
import type { MenuItem } from './Menu';
import { minutes } from './order';

interface PhaseHeadProps {
  phase: string;
  tracks: number;
  seconds: number;
  /** Number of tracks before this phase. */
  place: number;
}

/** The list handles the clicks: see `data-do`. Without tracks, the name is also the place to drop tracks. */
export const PhaseHead = memo(function PhaseHead({ phase, tracks, seconds, place }: PhaseHeadProps) {
  return (
    <div role="row" className="phase-head" data-head={phase} data-phase={phase} data-place={place} data-block={tracks ? undefined : 'empty'}>
      <h3 role="rowheader" className="cut" data-do="rename">{phase}</h3>
      <small role="gridcell">{tracks ? `${count(tracks, 'track')}, ${minutes(seconds)}` : 'no tracks yet'}</small>
      <span role="gridcell" className="push">
        <button className="quiet icon" data-do="phase-menu" aria-haspopup="menu" aria-label={`Change phase ${phase}`} title="Change this phase">
          <IconDots size={18} stroke={1.75} />
        </button>
      </span>
    </div>
  );
});

/** The name of a phase as a text field. Enter saves, Escape cancels. `onSave` returns false when the name cannot be used. */
export function PhaseField({ name, onSave, onCancel }: { name: string; onSave: (name: string) => boolean; onCancel: () => void }) {
  const closed = useRef(false);
  const save = (field: HTMLInputElement) => {
    if (closed.current) return;
    const text = field.value.trim();
    closed.current = true;
    if (!text || text === name) onCancel();
    else closed.current = onSave(text);
  };
  return (
    <div role="row" className="phase-head">
      <span role="gridcell" className="phase-field">
        <input
          type="text"
          aria-label="Name of the phase"
          placeholder="Name of the phase"
          defaultValue={name}
          maxLength={40}
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onBlur={(event) => save(event.currentTarget)}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key !== 'Enter' && event.key !== 'Escape') return;
            // Without this, the same key press also reaches the button that gets the focus next.
            event.preventDefault();
            if (event.key === 'Enter') return save(event.currentTarget);
            closed.current = true;
            onCancel();
          }}
        />
        <small>Enter saves, Escape cancels</small>
      </span>
    </div>
  );
}

interface PhaseCommands {
  rename: () => void;
  add: () => void;
  move: (to: number) => void;
  remove: () => void;
}

export function phaseMenu(phase: string, { phases }: SessionState, { rename, add, move, remove }: PhaseCommands): MenuItem[] {
  const at = phases.indexOf(phase);
  return [
    { label: 'Rename', icon: IconPencil, run: rename },
    { label: 'Add a phase after it', icon: IconPlus, run: add },
    { label: 'Move phase up', icon: IconArrowUp, disabled: at === 0, run: () => move(at - 1) },
    { label: 'Move phase down', icon: IconArrowDown, disabled: at === phases.length - 1, run: () => move(at + 1) },
    { label: 'Remove phase, keep its tracks', icon: IconTrash, disabled: phases.length === 1, run: remove },
  ];
}
