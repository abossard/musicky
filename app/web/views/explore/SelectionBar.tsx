import { IconTag, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { count } from '../../../core/session';
import { spellingOf } from '../../../core/tags';
import type { Track } from '../../../core/types';
import { useStore } from '../../store';
import { toggleTag } from '../../toggleTag';
import { Menu } from './Menu';

interface Props {
  chosen: Track[];
  tags: string[];
  /** The list shows only these tracks. */
  only: boolean;
  onOnly(only: boolean): void;
  onAdd(tracks: Track[]): void;
  onClear(): void;
  /** "Add to the set" is the main action of the view. */
  main: boolean;
}

/** What the person can do with the tracks that are chosen in the list or on the map. */
export function SelectionBar({ chosen, tags, only, onOnly, onAdd, onClear, main }: Props) {
  const set = useStore((s) => s.session.state.set);
  if (!chosen.length) return null;
  const inSet = new Set(set.map((item) => item.id));
  const fresh = chosen.filter((t) => !inSet.has(t.id));
  return (
    <div className="chosen-bar" role="group" aria-label="Chosen tracks">
      <button className="chosen-count" aria-pressed={only} title={only ? 'Show all tracks in the list' : 'Show only these tracks in the list'} onClick={() => onOnly(!only)}>{chosen.length} chosen</button>
      <button className={main ? 'go' : undefined} disabled={!fresh.length} onClick={() => onAdd(fresh)}>{fresh.length ? `Add ${fresh.length} to the set` : 'All are in the set'}</button>
      <Menu label="Tag the chosen tracks" className="icon" face={<IconTag size={18} stroke={1.75} />}>
        <Tags chosen={chosen} tags={tags} />
      </Menu>
      <button className="quiet icon" aria-label="Clear the choice" title="Clear the choice (Escape)" onClick={onClear}><IconX size={18} stroke={1.75} /></button>
    </div>
  );
}

function Tags({ chosen, tags }: { chosen: Track[]; tags: string[] }) {
  const [text, setText] = useState('');
  const ids = chosen.map((t) => t.id);
  const name = spellingOf(text, tags);
  return (
    <form
      className="tag-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name && !chosen.every((t) => t.tags.includes(name))) toggleTag(ids, name);
        setText('');
      }}
    >
      <label htmlFor="new-tag">New tag for {count(chosen.length, 'track')}</label>
      <div className="row">
        <input id="new-tag" type="text" value={text} maxLength={40} onChange={(event) => setText(event.target.value)} />
        <button disabled={!name}>Add</button>
      </div>
      {tags.length > 0 && (
        <div className="row scroll tag-choice" role="group" aria-label="Tags in use">
          {tags.map((tag) => (
            <button key={tag} type="button" aria-pressed={chosen.every((t) => t.tags.includes(tag))} onClick={() => toggleTag(ids, tag)}>{tag}</button>
          ))}
        </div>
      )}
    </form>
  );
}
