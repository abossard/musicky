import { IconHash } from '@tabler/icons-react';
import { useState } from 'react';
import { inPadOrder, knownWords, spellingOf } from '../../core/tags';
import type { Track } from '../../core/types';
import { Popover } from '../header/Popover';
import { getState } from '../store';
import { toggleTag, usePad } from '../toggleTag';
import { listOf, m, textOf } from '../words';

/** The number of tags of the track. A click shows them, and the person gives or takes tags. */
export function Tags({ track }: { track: Track }) {
  const { length } = track.tags;
  const words = listOf(inPadOrder(track.tags, usePad()));
  return (
    <Popover className={length ? undefined : 'icon'} label={m.deck_tags()} aria-label={words ? m.deck_tags_list({ tags: words }) : m.deck_tags_none()} title={words || m.deck_tags()} trigger={<><IconHash size={18} stroke={1.75} />{length || null}</>}>
      {() => <Choice key={track.id} track={track} />}
    </Popover>
  );
}

/** The words of the pad in their rows, then the other words of the track. Each has its place, so it does not move under the pointer. */
function Choice({ track }: { track: Track }) {
  const pad = usePad();
  const [text, setText] = useState('');
  const placed = new Set(pad.flatMap((row) => row.words));
  // A word that the person takes away stays here, so they can give it again.
  const [first] = useState(() => track.tags);
  const others = [...new Set([...first, ...track.tags])].filter((tag) => !placed.has(tag));
  const groups = [...pad.map((row) => ({ name: textOf(row.name), words: row.words.filter((w) => w !== null) })), { name: m.deck_other_tags(), words: others }];

  const add = () => {
    const tag = spellingOf(text, knownWords(getState().tracks, pad));
    if (tag && !track.tags.includes(tag)) toggleTag([track.id], tag);
    setText('');
  };
  return (
    <div className="stack">
      {groups.map(({ name, words }, i) => words.length > 0 && (
        <div key={i} className="row" role="group" aria-label={name}>
          <small className="tags-row">{name}</small>
          {words.map((tag) => (
            <button key={tag} aria-pressed={track.tags.includes(tag)} onClick={() => toggleTag([track.id], tag)}>
              {tag}
            </button>
          ))}
        </div>
      ))}
      <form
        className="deck-new-tag"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input type="text" aria-label={m.deck_add_tag()} placeholder={m.deck_add_tag()} value={text} maxLength={40} list="known-tags" onChange={(event) => setText(event.target.value)} />
        <datalist id="known-tags">{text && knownWords(getState().tracks, pad).map((tag) => <option key={tag} value={tag} />)}</datalist>
        <button disabled={!text.trim()}>{m.deck_add()}</button>
      </form>
      {!track.tags.length && <small>{m.deck_no_tags()}</small>}
    </div>
  );
}
