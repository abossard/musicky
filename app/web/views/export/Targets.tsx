import type { ExportTargets } from '../../../core/types';
import { VIRTUALDJ_GRID } from '../../../core/edits';
import { act, useStore } from '../../store';
import { m } from '../../words';

const TARGETS: { target: keyof ExportTargets; name: () => string; text: (list: string) => string }[] = [
  { target: 'hidden', name: m.export_hidden, text: () => m.export_hidden_text() },
  { target: 'visible', name: m.export_hashtags, text: () => m.export_hashtags_text() },
  { target: 'cues', name: m.export_cues, text: () => m.export_cues_text() },
  { target: 'list', name: m.export_list, text: (name) => m.export_list_text({ name }) },
];

const IN_VIRTUALDJ: (keyof ExportTargets)[] = ['cues', 'list', 'grids'];

export function Targets({ disabled, hasVirtualDj, outside }: { disabled: boolean; hasVirtualDj: boolean; outside: number }) {
  const targets = useStore((s) => s.session.state.targets);
  const name = useStore((s) => s.session.name);
  const grids = useStore((s) => s.session.state.set.filter(({ id }) => { const by = s.byId.get(id)?.grid.by; return by && by !== VIRTUALDJ_GRID; }).length);
  const shown = [
    ...TARGETS.filter(({ target }) => hasVirtualDj || !IN_VIRTUALDJ.includes(target)),
    // Without a beat grid of the person, there is nothing to decide.
    ...(hasVirtualDj && (grids || targets.grids) ? [{ target: 'grids' as const, name: m.export_grids, text: () => m.export_grids_text({ count: grids }) }] : []),
    ...(outside ? [{ target: 'outside' as const, name: m.export_outside_tags, text: () => m.export_outside_tags_text({ count: outside }) }] : []),
  ];
  return (
    <fieldset className="targets" disabled={disabled}>
      <legend>{m.export_to()}</legend>
      {shown.map(({ target, name: label, text }) => (
        <label key={target} className="check">
          <input
            type="checkbox"
            checked={target === 'outside' ? targets.outside !== false : targets[target] === true}
            aria-describedby={`target-${target}`}
            onChange={(event) => act({ type: 'targets', targets: { ...targets, [target]: event.target.checked } })}
          />
          <span>
            {label()}
            <small id={`target-${target}`}>{text(name)}</small>
          </span>
        </label>
      ))}
      {!hasVirtualDj && <small>{m.export_no_virtualdj()}</small>}
    </fieldset>
  );
}
