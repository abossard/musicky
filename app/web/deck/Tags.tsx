import { IconHash } from '@tabler/icons-react';
import { useState } from 'react';
import type { Track } from '../../core/types';
import { Popover } from '../header/Popover';
import { getState, useStore } from '../store';
import { toggleTag } from '../toggleTag';

const MOST_USED = 14;

/** The tags of the track and the tags that the person uses most, in one order that does not change under the pointer. */
function usefulTags(track: Track): string[] {
  const uses = new Map<string, number>();
  for (const t of getState().tracks) for (const tag of t.tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  const most = [...uses.keys()].sort((a, b) => uses.get(b)! - uses.get(a)!).slice(0, MOST_USED);
  return [...new Set([...track.tags, ...most])].sort((a, b) => a.localeCompare(b));
}

/** The number of tags of the track. A click shows them, and the person gives or takes tags. */
export function Tags({ track }: { track: Track }) {
  const { length } = track.tags;
  return (
    <Popover className={length ? undefined : 'icon'} label="Tags" aria-label={`Tags: ${track.tags.join(', ') || 'none'}`} title={track.tags.join(', ') || 'Tags'} trigger={<><IconHash size={18} stroke={1.75} />{length || null}</>}>
      {() => <Choice key={track.id} track={track} />}
    </Popover>
  );
}

function Choice({ track }: { track: Track }) {
  const [first] = useState(() => usefulTags(track));
  const [text, setText] = useState('');
  const known = useStore((s) => s.tracks);
  const tags = [...new Set([...first, ...track.tags])];
  const suggestions = text ? [...new Set(known.flatMap((t) => t.tags))].filter((tag) => tag.startsWith(text)).slice(0, 8) : [];

  const add = () => {
    const tag = text.replace(/^#+/, '').trim().replace(/\s+/g, ' ');
    if (tag && !track.tags.includes(tag)) toggleTag([track.id], tag);
    setText('');
  };
  return (
    <div className="stack">
      <form
        className="deck-new-tag"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input type="text" aria-label="New tag" placeholder="New tag" value={text} maxLength={40} list="known-tags" onChange={(event) => setText(event.target.value)} />
        <datalist id="known-tags">
          {suggestions.map((tag) => <option key={tag} value={tag} />)}
        </datalist>
        <button disabled={!text.trim()}>Add</button>
      </form>
      {tags.length ? (
        <div className="row" role="group" aria-label="Tags">
          {tags.map((tag) => (
            <button key={tag} aria-pressed={track.tags.includes(tag)} onClick={() => toggleTag([track.id], tag)}>
              {tag}
            </button>
          ))}
        </div>
      ) : (
        <small>No tags yet. Export writes them to the MP3 file as hashtags.</small>
      )}
    </div>
  );
}
