import { useMemo, type ReactNode } from 'react';
import { clock } from '../../../core/bars';
import { count } from '../../../core/session';
import type { Track } from '../../../core/types';
import { playOrStop } from '../../playOrStop';
import { useStore } from '../../store';
import { sameSongs } from './summary';

/** Things that only the person can put in order. */
export function Problems() {
  const tracks = useStore((s) => s.library.tracks);
  const missing = useMemo(() => tracks.filter((t) => t.missing), [tracks]);
  const same = useMemo(() => sameSongs(tracks), [tracks]);
  if (!missing.length && !same.length) return <p className="dim">There is nothing to do. All files are at their place, and each song is there one time.</p>;
  return (
    <div>
      {missing.length > 0 && (
        <Problem title={`${count(missing.length, 'file')} not at the known place`} text="Put the files back, or add the folder where they are now.">
          {missing.map((track) => (
            <li key={track.id} className="problem-song">
              <span className="cut" title={track.file}>{track.artist ? `${track.artist} - ${track.title}` : track.title}</span>
              <small className="cut">{track.folder}</small>
            </li>
          ))}
        </Problem>
      )}
      {same.length > 0 && (
        <Problem title={same.length === 1 ? '1 song exists more than one time' : `${same.length} songs exist more than one time`} text="Click a copy to hear it. Keep the best file and remove the others.">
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
      <strong>{artist ? `${artist} - ${title}` : title}</strong>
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
