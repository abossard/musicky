import type { ExportTargets } from '../../../core/types';
import { VIRTUALDJ_GRID } from '../../../core/edits';
import { count } from '../../../core/session';
import { act, useStore } from '../../store';

const TARGETS: { target: keyof ExportTargets; name: string; text: (list: string) => string }[] = [
  { target: 'hidden', name: 'Hidden tag', text: () => 'Beats, sections, key, energy, phase, and all that you changed or linked go into each MP3 file. Other players do not show them.' },
  { target: 'visible', name: 'Hashtags', text: () => 'Your tags and the phase go into the comment, such as #peak. Your other words there stay.' },
  { target: 'cues', name: 'Section cues in VirtualDJ', text: () => 'Each section gets a cue at its first beat. Your own cues stay.' },
  { target: 'list', name: 'Set list in VirtualDJ', text: (list) => `The route becomes a list with the name “${list}”, in play order. Songs that are aside go to a second list.` },
];

const IN_VIRTUALDJ: (keyof ExportTargets)[] = ['cues', 'list', 'grids'];

export function Targets({ disabled, hasVirtualDj, outside }: { disabled: boolean; hasVirtualDj: boolean; outside: number }) {
  const targets = useStore((s) => s.session.state.targets);
  const name = useStore((s) => s.session.name);
  const grids = useStore((s) => s.session.state.set.filter(({ id }) => { const by = s.byId.get(id)?.grid.by; return by && by !== VIRTUALDJ_GRID; }).length);
  const shown = [
    ...TARGETS.filter(({ target }) => hasVirtualDj || !IN_VIRTUALDJ.includes(target)),
    // Without a beat grid of the person, there is nothing to decide.
    ...(hasVirtualDj && (grids || targets.grids) ? [{ target: 'grids' as const, name: 'Your beat grids in VirtualDJ', text: () => `You decided the beat grid of ${count(grids, 'song')} in your set. VirtualDJ then uses the same tempo and the same bar 1.` }] : []),
    ...(outside ? [{ target: 'outside' as const, name: 'Tags of songs that are not in the set', text: () => `${count(outside, 'song')} with changed tags. Only the comment and the hidden tag change.` }] : []),
  ];
  return (
    <fieldset className="targets" disabled={disabled}>
      <legend>Where to write</legend>
      {shown.map(({ target, name: label, text }) => (
        <label key={target} className="check">
          <input
            type="checkbox"
            checked={target === 'outside' ? targets.outside !== false : targets[target] === true}
            aria-describedby={`target-${target}`}
            onChange={(event) => act({ type: 'targets', targets: { ...targets, [target]: event.target.checked } })}
          />
          <span>
            {label}
            <small id={`target-${target}`}>{text(name)}</small>
          </span>
        </label>
      ))}
      {!hasVirtualDj && <small>Musicky did not find VirtualDJ on this computer, so it writes only to the MP3 files.</small>}
    </fieldset>
  );
}
