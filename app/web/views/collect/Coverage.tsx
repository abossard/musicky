import type { JobName } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';

interface Part {
  name: string;
  tracks: number;
  /** The job that adds this knowledge to the tracks that do not have it. */
  job?: JobName;
}

/** For how many tracks Musicky has each kind of knowledge, and what to do about the rest. */
export function Coverage() {
  const { coverage, tracks } = useStore((s) => s.library);
  const busy = useStore((s) => s.job?.running ?? false);
  const { allin1 = 0, dropdetector = 0, edmformer = 0 } = coverage.candidates;
  const sections = Math.max(allin1, edmformer);
  const parts: Part[] = [
    { name: 'On the sound map', tracks: tracks.filter((t) => t.x != null).length, job: 'map' },
    { name: 'Full waveform', tracks: coverage.withWave, job: 'waves' },
    { name: 'Drops with a second look', tracks: dropdetector, job: 'dropdetector' },
    // The program for this needs more memory than most computers have, so there is no button for it.
    ...(sections ? [{ name: 'Sections with a second look', tracks: sections }] : []),
    { name: 'Key', tracks: coverage.withKey },
    { name: 'Energy', tracks: coverage.withEnergy },
    { name: 'In VirtualDJ', tracks: coverage.inVirtualDj },
    { name: 'Checked by you', tracks: coverage.withAnswers },
  ];
  return (
    <>
      <dl className="meter knows">{parts.map((part) => <Row key={part.name} part={part} all={coverage.tracks} busy={busy} />)}</dl>
      {coverage.withWave < coverage.tracks && <p className="dim">A full waveform shows the voice, the melody and the drums at each moment. It can take some hours for all tracks. You can stop it and continue later. A track that you open comes first.</p>}
      {dropdetector < coverage.tracks && <p className="dim">A second look makes the drops more exact. It can take hours. You can stop it and continue later.</p>}
      <p className="dim">Key and energy come from the tags of Mixed In Key.</p>
    </>
  );
}

function Row({ part: { name, tracks, job }, all, busy }: { part: Part; all: number; busy: boolean }) {
  const open = all - tracks;
  return (
    <div className="knows-row" data-action={Boolean(job && open)}>
      <dt>{name}</dt>
      <dd className="bar" aria-hidden><i style={{ width: `${all ? (tracks / all) * 100 : 0}%` }} /></dd>
      <dd className="value">{tracks} of {all}</dd>
      {job && open > 0 && (
        <dd>
          <button disabled={busy} aria-label={`${name}: add ${open} tracks`} onClick={() => void attempt(() => api.startJob(job))}>Add {open}</button>
        </dd>
      )}
    </div>
  );
}
