import { useState, type ReactNode } from 'react';
import { clock } from '../../core/bars';
import type { Label, Track, TrackDetail } from '../../core/types';
import { COLOR } from '../draw/strip';
import { player } from '../player';
import { getState, toggleTag, useStore } from '../store';
import { Zoom } from './Zoom';

/** More about the track in the deck: the waveform near the playhead, tags, cues, and what the analysis found. */
export function Detail({ track, detail }: { track: Track; detail: TrackDetail | null }) {
  return (
    <div id="deck-detail" className="deck-detail">
      <Zoom track={track} detail={detail} />
      <div className="deck-facts">
        <Tags key={track.id} track={track} />
        <Places
          title="Events"
          empty="The analysis found no events."
          track={track}
          loading={!detail}
          places={(detail?.events ?? []).map((e) => ({ name: EVENTS[e.kind] ?? e.kind, time: e.time, note: `bar ${e.bar}`, color: COLOR[e.kind as Label] }))}
        />
        <Places
          title="VirtualDJ cues"
          empty={track.inVirtualDj ? 'No cues in VirtualDJ.' : 'This track is not in VirtualDJ.'}
          track={track}
          loading={!detail}
          places={(detail?.virtualDjCues ?? []).map((c) => ({ name: c.name || `Cue ${c.number ?? ''}`, time: c.time, note: String(c.number ?? '') }))}
        />
        <Fact title="Analysis">
          <ul>
            {['rules', ...track.sources.filter((s) => s !== 'rules')].map((source) => <li key={source}>{SOURCES[source] ?? source}</li>)}
          </ul>
          <small>
            Beat grid {track.grid.confidence == null ? 'not rated' : `${track.grid.confidence}% sure`}, {track.bars} bars
            {track.answers > 0 && `, ${track.answers} of your answers`}
          </small>
        </Fact>
      </div>
    </div>
  );
}

const SOURCES: Record<string, string> = { rules: 'Beats, stems, and rules', allin1: 'Structure model (allin1)', dropdetector: 'Drop detector', edmformer: 'EDMFormer' };

const EVENTS: Record<string, string> = { vocal_in: 'vocal starts', vocal_out: 'vocal stops', entry: 'beat enters' };

function Fact({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="row">
        <h3>{title}</h3>
        {action}
      </div>
      <div className="scroll">{children}</div>
    </section>
  );
}

interface Place {
  name: string;
  time: number;
  note: string;
  color?: string;
}

function Places({ title, empty, track, loading, places }: { title: string; empty: string; track: Track; loading: boolean; places: Place[] }) {
  return (
    <Fact title={title}>
      {places.length ? (
        <ul className="places">
          {places.map((p, i) => (
            <li key={i}>
              <button className="quiet" onClick={() => player.play(track, Math.max(0, p.time))}>
                <i style={{ background: p.color ?? 'var(--dim)' }} />
                <span className="cut">{p.name}</span>
                <small>{p.note}</small>
                <small>{clock(p.time)}</small>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !loading && <small>{empty}</small>
      )}
    </Fact>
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
  const form = (
    <form
      className="row push"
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
  );
  return (
    <Fact title="Tags" action={form}>
      {tags.length ? (
        <div className="row">
          {tags.map((tag) => (
            <button key={tag} aria-pressed={track.tags.includes(tag)} onClick={() => toggleTag([track.id], tag)}>
              {tag}
            </button>
          ))}
        </div>
      ) : (
        <small>No tags yet. Musicky writes tags to the MP3 file as hashtags when you export.</small>
      )}
    </Fact>
  );
}
