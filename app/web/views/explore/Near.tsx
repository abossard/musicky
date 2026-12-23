import { IconX } from '@tabler/icons-react';
import type { Track, TrackId } from '../../../core/types';
import { api } from '../../api';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { JobProgress } from '../collect/JobProgress';
import { JOB_TITLES } from '../collect/jobs';
import type { Search } from './useSearch';
import { m } from '../../words';

/* The near list: what fits after a song, and what sounds like it. */

type Near = Pick<Search, 'sort' | 'after' | 'like' | 'likeWord'>;

/** The new values for the near list `sort`. It starts with the chosen songs, else with the track in the deck. */
export function turnOn(sort: 'next' | 'like', chosen: readonly Track[], current: TrackId | null): Partial<Near> {
  if (sort === 'next') return { sort, after: current };
  return { sort, like: chosen.length ? chosen.map((t) => t.id) : current ? [current] : [], likeWord: null };
}

interface Props {
  search: Near;
  /** The start songs of the present list. */
  starts: Track[];
  change(part: Partial<Search>): void;
  onSwitch(sort: 'next' | 'like'): void;
}

const WAYS = [['next', m.explore_sort_next], ['like', m.explore_sort_like]] as const;

/** The bar above the list while it is a near list. */
export function NearBar({ search: { sort, likeWord }, starts, change, onSwitch }: Props) {
  const current = useStore((s) => s.current);
  if (sort !== 'next' && sort !== 'like') return null;
  const before = sort === 'next' ? m.explore_near_after : m.explore_near_like;
  const names = !starts.length ? null : likeWord ? m.explore_near_like_tag({ tag: likeWord }) : starts.length > 1 ? m.explore_near_like_count({ count: starts.length }) : before({ title: starts[0].title });
  const isDeck = starts.length === 1 && starts[0].id === current;
  return (
    <div className="near-bar" role="group" aria-label={m.explore_near_list()}>
      <span className="segments">
        {WAYS.map(([way, name]) => <button key={way} aria-pressed={sort === way} onClick={() => sort !== way && onSwitch(way)}>{name()}</button>)}
      </span>
      <button className="quiet icon push" aria-label={m.explore_sort_back()} title={m.explore_sort_back_title()} onClick={() => change({ sort: 'name' })}><IconX size={18} stroke={1.75} /></button>
      <small className="cut" title={starts.map((t) => t.title).join('\n')}>{names ?? m.explore_near_load_first()}</small>
      <button className="quiet" disabled={!current || isDeck} onClick={() => change(sort === 'next' ? { after: current } : { like: [current!], likeWord: null })}>{m.explore_use_deck_track()}</button>
    </div>
  );
}

/** Says that Musicky does not know the sound of a song, and measures it when the person asks. */
export function Unmeasured({ text }: { text: string }) {
  const job = useStore((s) => s.job);
  const mapping = job?.job === 'map' && (job.running || job.failed);
  return (
    <div className="stack unmeasured">
      <p role="status">{text}</p>
      {mapping && <JobProgress job={job} title={JOB_TITLES.map()} />}
      {!job?.running && <div><button onClick={() => void attempt(() => api.startJob('map'))}>{m.explore_measure_sound()}</button></div>}
    </div>
  );
}
