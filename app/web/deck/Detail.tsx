import { IconVolume } from '@tabler/icons-react';
import { useState } from 'react';
import type { Track, TrackDetail } from '../../core/types';
import { volume } from '../player/output';
import { getState, useStore } from '../store';
import { toggleTag } from '../toggleTag';
import { Zoom } from './Zoom';

/** More about the track in the deck: the large waveform with the cues of VirtualDJ, the tags, and the volume. */
export function Detail({ track, detail }: { track: Track; detail: TrackDetail | null }) {
  return (
    <div id="deck-detail" className="deck-detail">
      <Zoom track={track} detail={detail} />
      <div className="deck-line">
        <Tags key={track.id} track={track} />
        <Volume />
      </div>
    </div>
  );
}

const MOST_USED = 14;

/** The tags of the track and the tags that the person uses most, in one order that does not change under the pointer. */
function usefulTags(track: Track): string[] {
  const uses = new Map<string, number>();
  for (const t of getState().tracks) for (const tag of t.tags) uses.set(tag, (uses.get(tag) ?? 0) + 1);
  const most = [...uses.keys()].sort((a, b) => uses.get(b)! - uses.get(a)!).slice(0, MOST_USED);
  return [...new Set([...track.tags, ...most])].sort((a, b) => a.localeCompare(b));
}

function Tags({ track }: { track: Track }) {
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
    <>
      <form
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
        <div className="deck-tags scroll" role="group" aria-label="Tags">
          {tags.map((tag) => (
            <button key={tag} aria-pressed={track.tags.includes(tag)} onClick={() => toggleTag([track.id], tag)}>
              {tag}
            </button>
          ))}
        </div>
      ) : (
        <small className="cut">No tags yet. Export writes them to the MP3 file as hashtags.</small>
      )}
    </>
  );
}

/** How loud Musicky plays, not how loud the computer is. */
function Volume() {
  const [value, setValue] = useState(volume.get);
  const change = (next: number) => {
    setValue(next);
    volume.set(next);
  };
  return (
    <label className="deck-volume" title="Volume of Musicky">
      <IconVolume size={18} stroke={1.75} aria-hidden />
      <input type="range" aria-label="Volume" min={0} max={1} step={0.05} value={value} onChange={(event) => change(event.target.valueAsNumber)} />
    </label>
  );
}
