import { IconTag, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import type { Track } from '../../../core/types';
import { addToSet, notify, toggleTag, useStore } from '../../store';
import { Menu } from './Menu';
import { count } from './words';

/** What the person can do with the tracks that are chosen in the list or on the map. */
export function SelectionBar({ chosen, tags, onClear }: { chosen: Track[]; tags: string[]; onClear(): void }) {
  const set = useStore((s) => s.session.state.set);
  if (!chosen.length) return null;
  const inSet = new Set(set.map((item) => item.id));
  const fresh = chosen.filter((t) => !inSet.has(t.id)).map((t) => t.id);
  const add = () => {
    addToSet(fresh);
    notify(`${count(fresh.length, 'track')} added to the set.`);
    onClear();
  };
  return (
    <div className="selection" role="group" aria-label="Chosen tracks">
      <span className="selection-count">{chosen.length} chosen</span>
      <button className="go" disabled={!fresh.length} onClick={add}>{fresh.length ? `Add ${count(fresh.length, 'track')} to the set` : 'All are in the set'}</button>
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
  const name = text.trim().replace(/^#/, '');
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
        <input id="new-tag" type="text" value={text} autoFocus maxLength={40} onChange={(event) => setText(event.target.value)} />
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
