import type { JobName } from '../../../core/types';
import { api } from '../../api';
import { attempt, useStore } from '../../store';

interface Part {
  name: string;
  tracks: number;
  /** The job that adds this knowledge to the tracks that do not have it. */
  job?: JobName;
}

/** For how many tracks Musicky has each kind of knowledge, and what to do about the rest. */
export function Coverage() {
  const library = useStore((s) => s.library);
  const busy = useStore((s) => s.job?.running ?? false);
  const { coverage, tracks } = library;
  const { allin1 = 0, dropdetector = 0, edmformer = 0 } = coverage.candidates;
  const fromMusicky: Part[] = [
    { name: 'Place on the sound map', tracks: tracks.filter((t) => t.x != null).length, job: 'map' },
    { name: 'Second opinion on drops', tracks: dropdetector, job: 'dropdetector' },
    { name: 'Second opinion on sections', tracks: allin1, job: 'allin1' },
    ...(edmformer ? [{ name: 'Third opinion on sections', tracks: edmformer }] : []),
  ];
  const fromOthers: Part[] = [
    { name: 'Key', tracks: coverage.withKey },
    { name: 'Energy', tracks: coverage.withEnergy },
    { name: 'In VirtualDJ', tracks: coverage.inVirtualDj },
    { name: 'Checked by you', tracks: coverage.withAnswers },
  ];
  const canAdd = fromMusicky.some((part) => part.job && part.tracks < coverage.tracks);
  return (
    <>
      <dl className="meter knows">{fromMusicky.map((part) => <Row key={part.name} part={part} all={coverage.tracks} busy={busy} />)}</dl>
      {canAdd && <p className="dim">More opinions make the sections more exact. A run can take hours. When you stop it, Musicky keeps what is ready and continues there the next time.</p>}
      <dl className="meter knows">{fromOthers.map((part) => <Row key={part.name} part={part} all={coverage.tracks} busy={busy} />)}</dl>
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
