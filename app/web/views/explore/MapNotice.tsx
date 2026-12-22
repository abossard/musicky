import type { JobStatus } from '../../../core/types';
import { api } from '../../api';
import { attempt, useStore } from '../../store';
import { count } from './words';

const working = (job: JobStatus | null) => job?.running;

/** Says that tracks have no place on the map, and starts the work that gives them one. */
export function MapNotice({ unplaced, total, only, onOnly }: { unplaced: number; total: number; only: boolean; onOnly(only: boolean): void }) {
  const job = useStore((s) => s.job);
  if (!unplaced) return null;
  const mapping = working(job) && job?.job === 'map';
  const text = mapping
    ? `Musicky makes the map. ${job?.message ?? ''}`
    : job?.job === 'map' && job.failed
      ? `The map is not ready. ${job.message}`
      : unplaced === total
        ? 'The map is empty. Musicky must compare the sound of your tracks first.'
        : `${count(unplaced, 'track')} ${unplaced === 1 ? 'is' : 'are'} not on the map yet.`;
  return (
    <div className="map-notice" role="status">
      <span>{text}</span>
      {mapping && <progress value={job?.progress ?? undefined} aria-label="Progress of the map" />}
      <button disabled={working(job)} onClick={() => void attempt(() => api.startJob('map'))}>{unplaced === total ? 'Make the map' : 'Update the map'}</button>
      {unplaced < total && <button className="quiet" aria-pressed={only} onClick={() => onOnly(!only)}>Show only these</button>}
    </div>
  );
}
