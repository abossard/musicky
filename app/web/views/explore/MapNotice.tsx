import { count } from '../../../core/session';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';

/** Says that tracks have no place on the map, and starts the work that gives them one. */
export function MapNotice({ unplaced, total, only, onOnly }: { unplaced: number; total: number; only: boolean; onOnly(only: boolean): void }) {
  const job = useStore((s) => s.job);
  if (!unplaced) return null;
  const empty = unplaced === total;
  const mapping = job?.running && job.job === 'map';
  const text = mapping
    ? job.message || 'Musicky makes the map.'
    : job?.job === 'map' && job.failed
      ? `The map is not ready. ${job.message}`
      : empty
        ? 'The map is empty. Musicky must compare the sound of your tracks first.'
        : `${count(unplaced, 'track')} ${unplaced === 1 ? 'is' : 'are'} not on the map yet.`;
  return (
    <div className={empty ? 'map-notice empty' : 'map-notice'} role="status">
      <span>{text}</span>
      {mapping && <progress value={job?.progress ?? undefined} aria-label="Progress of the map" />}
      <button disabled={job?.running} onClick={() => void attempt(() => api.startJob('map'))}>{empty ? 'Make the map' : 'Update the map'}</button>
      {!empty && <button aria-pressed={only} onClick={() => onOnly(!only)}>Show only these</button>}
    </div>
  );
}
