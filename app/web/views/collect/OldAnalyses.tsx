import { useMemo, useState } from 'react';
import { count } from '../../../core/session';
import type { TrackId } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import './OldAnalyses.css';
import { analysisTime } from './time';

/** One line for the tracks with an old analysis that has errors. The person can take single tracks out, and starts the new analysis. */
export function OldAnalyses() {
  const tracks = useStore((s) => s.library.tracks);
  const seconds = useStore((s) => s.library.secondsForTrack);
  const busy = useStore((s) => s.job?.running ?? false);
  const old = useMemo(() => tracks.filter((t) => t.old && !t.missing).sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title)), [tracks]);
  const [out, setOut] = useState<ReadonlySet<TrackId>>(new Set());
  if (!old.length) return null;
  const chosen = old.filter((track) => !out.has(track.id));
  const toggle = (id: TrackId) => setOut(new Set(out.has(id) ? [...out].filter((other) => other !== id) : [...out, id]));
  return (
    <div className="old">
      <details className="problem">
        <summary>
          <span>
            {count(old.length, 'track has', 'tracks have')} an old analysis with errors
            <small>{chosen.length > 0 && `New ones take ${analysisTime(chosen.length, seconds)}. `}QLC+ reads the same files.</small>
          </span>
        </summary>
        <p className="dim">The beats or the bars of these tracks are wrong. A new analysis repairs them. You can stop it and go on later. Musicky keeps a copy of each old analysis, and your answers and changes stay.</p>
        <ul className="scroll">
          <li>
            <label className="check">
              <input
                type="checkbox"
                checked={chosen.length === old.length}
                ref={(box) => {
                  if (box) box.indeterminate = chosen.length > 0 && chosen.length < old.length;
                }}
                onChange={() => setOut(new Set(chosen.length === old.length ? old.map((track) => track.id) : []))}
              />
              All tracks
            </label>
          </li>
          {old.map(({ id, artist, title, folder, file }) => (
            <li key={id}>
              <label className="check" title={file}>
                <input type="checkbox" checked={!out.has(id)} onChange={() => toggle(id)} />
                <span className="cut">{artist ? `${artist} - ${title}` : title}</span>
                <small>{folder}</small>
              </label>
            </li>
          ))}
        </ul>
      </details>
      <button disabled={busy || !chosen.length} onClick={() => void attempt(() => api.startJob('repair', { tracks: chosen.map((track) => track.id) }))}>
        {chosen.length > 0 && chosen.length < old.length ? `Analyze ${chosen.length} again` : old.length === 1 ? 'Analyze it again' : 'Analyze them again'}
      </button>
    </div>
  );
}
