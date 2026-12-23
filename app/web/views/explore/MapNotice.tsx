import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { m, textOf } from '../../words';

/** Says that tracks have no place on the map, and starts the work that gives them one. */
export function MapNotice({ unplaced, total, only, onOnly }: { unplaced: number; total: number; only: boolean; onOnly(only: boolean): void }) {
  const job = useStore((s) => s.job);
  if (!unplaced) return null;
  const empty = unplaced === total;
  const mapping = job?.running && job.job === 'map';
  const text = mapping
    ? job.message ? textOf(job.message) : m.explore_map_making()
    : job?.job === 'map' && job.failed
      ? m.explore_map_failed({ reason: job.message ? textOf(job.message) : '' })
      : empty
        ? m.explore_map_empty()
        : m.explore_map_unplaced({ count: unplaced });
  return (
    <div className={empty ? 'map-notice empty' : 'map-notice'} role="status">
      <span>{text}</span>
      {mapping && <progress value={job?.progress ?? undefined} aria-label={m.explore_map_progress()} />}
      <button disabled={job?.running} onClick={() => void attempt(() => api.startJob('map'))}>{empty ? m.explore_map_make() : m.explore_map_update()}</button>
      {!empty && <button aria-pressed={only} onClick={() => onOnly(!only)}>{m.explore_map_only()}</button>}
    </div>
  );
}
