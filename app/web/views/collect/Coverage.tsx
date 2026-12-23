import type { JobName } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { m } from '../../words';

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
    { name: m.collect_part_on_map(), tracks: tracks.filter((t) => t.x != null).length, job: 'map' },
    { name: m.collect_part_waveform(), tracks: coverage.withWave, job: 'waves' },
    // This program is not part of the setup, so only a library with its results shows it.
    ...(dropdetector ? [{ name: m.collect_job_dropdetector(), tracks: dropdetector, job: 'dropdetector' as const }] : []),
    // The program for this needs more memory than most computers have, so there is no button for it.
    ...(sections ? [{ name: m.collect_job_allin1(), tracks: sections }] : []),
    { name: m.export_key(), tracks: coverage.withKey },
    { name: m.explore_measure_energy(), tracks: coverage.withEnergy },
    { name: m.collect_part_in_virtualdj(), tracks: coverage.inVirtualDj },
    { name: m.collect_part_answered(), tracks: coverage.withAnswers },
  ];
  return (
    <>
      <dl className="meter knows">{parts.map((part, i) => <Row key={i} part={part} all={coverage.tracks} busy={busy} />)}</dl>
      {parts.some(({ job, tracks: known }) => job && known < coverage.tracks) && (
        <p className="dim">{m.collect_coverage_hours()}</p>
      )}
      <p className="dim">{m.collect_coverage_mixed_in_key()}</p>
    </>
  );
}

function Row({ part: { name, tracks, job }, all, busy }: { part: Part; all: number; busy: boolean }) {
  const open = all - tracks;
  return (
    <div className="knows-row" data-action={Boolean(job && open)}>
      <dt>{name}</dt>
      <dd className="bar" aria-hidden><i style={{ width: `${all ? (tracks / all) * 100 : 0}%` }} /></dd>
      <dd className="value">{m.collect_part_of_all({ count: tracks, total: all })}</dd>
      {job && open > 0 && (
        <dd>
          <button disabled={busy} aria-label={m.collect_part_add_label({ name, count: open })} onClick={() => void attempt(() => api.startJob(job))}>{m.collect_part_add({ count: open })}</button>
        </dd>
      )}
    </div>
  );
}
