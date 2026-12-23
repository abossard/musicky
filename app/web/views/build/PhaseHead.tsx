import { IconArrowDown, IconArrowUp, IconDots, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { memo, useRef } from 'react';
import type { SessionState } from '../../../core/types';
import type { MenuItem } from './Menu';
import { minutes } from './order';
import { m } from '../../words';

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
      <small role="gridcell">{tracks ? m.build_set_length({ count: tracks, time: minutes(seconds) }) : m.build_no_tracks()}</small>
      <span role="gridcell" className="push">
        <button className="quiet icon" data-do="phase-menu" aria-haspopup="menu" aria-label={m.build_edit_phase_named({ phase })} title={m.build_edit_phase()}>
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
          aria-label={m.build_phase_name()}
          placeholder={m.build_phase_name()}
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
        <small>{m.build_phase_field_keys()}</small>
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
    { label: m.app_rename(), icon: IconPencil, run: rename },
    { label: m.build_add_phase_after(), icon: IconPlus, run: add },
    { label: m.build_phase_up(), icon: IconArrowUp, disabled: at === 0, run: () => move(at - 1) },
    { label: m.build_phase_down(), icon: IconArrowDown, disabled: at === phases.length - 1, run: () => move(at + 1) },
    { label: m.build_remove_phase(), icon: IconTrash, disabled: phases.length === 1, run: remove },
  ];
}
