import { IconArrowMerge, IconDots, IconPencil, IconScissors } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import type { GroupId, SoundGroup, Track } from '../../../core/types';
import { notify } from '../../notice';
import { act, getState } from '../../store';
import { Menu } from './Menu';
import { splitGroup } from './split';

interface Props {
  groups: SoundGroup[];
  /** The tracks in the folders of the session. */
  tracks: Track[];
  chosen: GroupId | null;
  onChoose(group: GroupId): void;
}

/** New groups get high numbers. The analysis can then add groups later without a conflict. */
const FIRST_OWN_GROUP = 1000;
const membersOf = (group: GroupId) => getState().tracks.filter((t) => t.group === group);

function merge(from: SoundGroup, into: SoundGroup) {
  act({ type: 'mergeGroup', from: from.id, into: into.id });
  notify(`${from.name} is now part of ${into.name}.`);
}

function split(group: SoundGroup) {
  const { groups } = getState();
  const part = splitGroup(membersOf(group.id), group.name, groups.map((g) => g.name));
  if (!part) return notify('Musicky cannot split this group. Its tracks are at one place on the map.', true);
  act({ type: 'splitGroup', into: Math.max(FIRST_OWN_GROUP - 1, ...groups.map((g) => g.id)) + 1, ...part });
  notify(`${part.ids.length} tracks are now in ${part.name}.`);
}

/** The sound groups. The person can choose one, and change them. */
export function Groups({ groups, tracks, chosen, onChoose }: Props) {
  const [renaming, setRenaming] = useState<GroupId | null>(null);
  const counts = useMemo(() => {
    const result = new Map<GroupId, number>();
    for (const { group } of tracks) if (group != null) result.set(group, (result.get(group) ?? 0) + 1);
    return result;
  }, [tracks]);
  const present = groups.filter((g) => counts.has(g.id));
  if (!present.length) return null;
  return (
    <ul className="sound-groups" aria-label="Sound groups">
      {present.map((group) =>
        group.id === renaming ? (
          <li key={group.id}><Rename group={group} onDone={() => setRenaming(null)} /></li>
        ) : (
          <li key={group.id}>
            <button className="sound-group" aria-pressed={group.id === chosen} title={group.name} onClick={() => onChoose(group.id)}>
              <span className="cut">{group.name}</span>
              <small>{counts.get(group.id)}</small>
            </button>
            <Menu label={`Change the group ${group.name}`} className="quiet icon group-tools" face={<IconDots size={18} stroke={1.75} />}>
              <button data-close onClick={() => setRenaming(group.id)}><IconPencil size={18} stroke={1.75} />Rename</button>
              <button data-close onClick={() => split(group)}><IconScissors size={18} stroke={1.75} />Split in two</button>
              {present.length > 1 && <p><IconArrowMerge size={18} stroke={1.75} />Merge into</p>}
              {present.filter((other) => other !== group).map((other) => (
                <button key={other.id} data-close className="merge-into" onClick={() => merge(group, other)}>{other.name}</button>
              ))}
            </Menu>
          </li>
        ),
      )}
    </ul>
  );
}

function Rename({ group, onDone }: { group: SoundGroup; onDone: () => void }) {
  const save = (value: string) => {
    const name = value.trim();
    if (name && name !== group.name) act({ type: 'renameGroup', group: group.id, name });
    onDone();
  };
  return (
    <input
      type="text"
      className="group-name"
      aria-label={`New name for ${group.name}`}
      defaultValue={group.name}
      maxLength={60}
      autoFocus
      onFocus={(event) => event.target.select()}
      onBlur={(event) => save(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') save(event.currentTarget.value);
        if (event.key === 'Escape') onDone();
      }}
    />
  );
}
