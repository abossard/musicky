import { useMemo, type ReactNode } from 'react';
import { clock } from '../../../core/bars';
import type { Track } from '../../../core/types';
import { playOrStop } from '../../playOrStop';
import { useStore } from '../../store';
import { m } from '../../words';
import { duplicatesOf, songLine } from './summary';

/** Things that only the person can put in order. */
export function Problems() {
  const tracks = useStore((s) => s.library.tracks);
  const missing = useMemo(() => tracks.filter((t) => t.missing), [tracks]);
  const same = useMemo(() => duplicatesOf(tracks), [tracks]);
  if (!missing.length && !same.length) return <p className="dim">{m.collect_no_problems()}</p>;
  return (
    <div>
      {missing.length > 0 && (
        <Problem title={m.collect_missing_title({ count: missing.length })} text={m.collect_missing_text()}>
          {missing.map((track) => (
            <li key={track.id} className="problem-song">
              <span className="cut" title={track.file}>{songLine(track.artist, track.title)}</span>
              <small className="cut">{track.folder}</small>
            </li>
          ))}
        </Problem>
      )}
      {same.length > 0 && (
        <Problem title={m.collect_duplicates_title({ count: same.length })} text={m.collect_duplicates_text()}>
          {same.map((copies) => <Song key={copies[0].id} copies={copies} />)}
        </Problem>
      )}
    </div>
  );
}

function Problem({ title, text, children }: { title: string; text: string; children: ReactNode }) {
  return (
    <details className="problem">
      <summary>{title}</summary>
      <p className="dim">{text}</p>
      <ul className="scroll">{children}</ul>
    </details>
  );
}

function Song({ copies }: { copies: Track[] }) {
  const current = useStore((s) => s.current);
  const [{ artist, title }] = copies;
  return (
    <li className="problem-song">
      <strong>{songLine(artist, title)}</strong>
      <span className="list">
        {copies.map((track) => (
          <button key={track.id} aria-pressed={track.id === current} onClick={() => playOrStop(track)}>
            <span className="problem-file">{track.file}</span>
            <small>{track.folder}<br />{clock(track.duration)}</small>
          </button>
        ))}
      </span>
    </li>
  );
}
