import { IconTag, IconX } from '@tabler/icons-react';
import { useState } from 'react';
import { knownWords, spellingOf } from '../../../core/tags';
import type { Track } from '../../../core/types';
import { useStore } from '../../store';
import { toggleTag, usePad } from '../../toggleTag';
import { Menu } from './Menu';
import { m } from '../../words';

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
    <div className="chosen-bar" role="group" aria-label={m.explore_selected_tracks()}>
      <button className="chosen-count" aria-pressed={only} title={only ? m.explore_show_all_title() : m.explore_show_selected_title()} onClick={() => onOnly(!only)}>{m.explore_selected_count({ count: chosen.length })}</button>
      <button className={main ? 'go' : undefined} disabled={!fresh.length} onClick={() => onAdd(fresh)}>{fresh.length ? m.explore_add_count({ count: fresh.length }) : m.explore_all_in_set()}</button>
      <Menu label={m.explore_tag_selected()} className="icon" face={<IconTag size={18} stroke={1.75} />}>
        <Tags chosen={chosen} tags={tags} />
      </Menu>
      <button className="quiet icon" aria-label={m.explore_clear_selection()} title={m.explore_clear_title()} onClick={onClear}><IconX size={18} stroke={1.75} /></button>
    </div>
  );
}

function Tags({ chosen, tags }: { chosen: Track[]; tags: string[] }) {
  const [text, setText] = useState('');
  const ids = chosen.map((t) => t.id);
  const name = spellingOf(text, [...knownWords([], usePad()), ...tags]);
  return (
    <form
      className="tag-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name && !chosen.every((t) => t.tags.includes(name))) toggleTag(ids, name);
        setText('');
      }}
    >
      <label htmlFor="new-tag">{m.explore_new_tag_for({ count: chosen.length })}</label>
      <div className="row">
        <input id="new-tag" type="text" value={text} maxLength={40} onChange={(event) => setText(event.target.value)} />
        <button disabled={!name}>{m.deck_add()}</button>
      </div>
      {tags.length > 0 && (
        <div className="row scroll tag-choice" role="group" aria-label={m.explore_tags_in_use()}>
          {tags.map((tag) => (
            <button key={tag} type="button" aria-pressed={chosen.every((t) => t.tags.includes(tag))} onClick={() => toggleTag(ids, tag)}>{tag}</button>
          ))}
        </div>
      )}
    </form>
  );
}
