import type { ExportTargets } from '../../../core/types';
import { act, useStore } from '../../store';

const TARGETS: { target: keyof ExportTargets; name: string; text: (list: string) => string }[] = [
  { target: 'hidden', name: 'Hidden analysis tag', text: () => 'Beats, sections, key, energy, and phase go into each MP3 file. Other players do not show them.' },
  { target: 'visible', name: 'Hashtags', text: () => 'Your tags and the phase go into the comment, such as #peak. Your other words there stay.' },
  { target: 'cues', name: 'Section cues in VirtualDJ', text: () => 'Each section gets a cue at its first beat. Your own cues stay.' },
  { target: 'list', name: 'Set list in VirtualDJ', text: (list) => `The set becomes a list with the name “${list}”, in play order.` },
];

export function Targets({ disabled }: { disabled: boolean }) {
  const targets = useStore((s) => s.session.state.targets);
  const name = useStore((s) => s.session.name);
  return (
    <fieldset className="targets" disabled={disabled}>
      <legend>Where to write</legend>
      {TARGETS.map(({ target, name: label, text }) => (
        <label key={target} className="check">
          <input
            type="checkbox"
            checked={targets[target]}
            aria-describedby={`target-${target}`}
            onChange={(event) => act({ type: 'targets', targets: { ...targets, [target]: event.target.checked } })}
          />
          <span>
            {label}
            <small id={`target-${target}`}>{text(name)}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}
