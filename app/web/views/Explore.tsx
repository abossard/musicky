import { IconArrowsShuffle, IconPlayerPlayFilled, IconPlayerStopFilled, IconSearch } from '@tabler/icons-react';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { EMPTY_SESSION, inScope } from '../../core/session';
import type { GroupId, Track, TrackId } from '../../core/types';
import { registerKeys } from '../Help';
import { player, usePlaying } from '../player';
import { goTo, load, useStore } from '../store';
import './Explore.css';
import { matcher, sortTracks, SORTS, tagsOf, type Sort } from './explore/find';
import { Groups } from './explore/Groups';
import { MapNotice } from './explore/MapNotice';
import { Results } from './explore/Results';
import { SelectionBar } from './explore/SelectionBar';
import { SoundMap } from './explore/SoundMap';
import type { Measure } from './explore/tone';
import { count } from './explore/words';

registerKeys('explore', [
  { keys: 'Up, Down', text: 'Go to the track before or after. It plays if a track plays now.' },
  { keys: 'Shift Up, Shift Down', text: 'Choose more tracks' },
  { keys: 'Enter', text: 'Add the track or the chosen tracks to the set' },
  { keys: '/', text: 'Search' },
  { keys: 'Escape', text: 'Clear the choice of tracks' },
]);

/** What the person looks for. */
interface Search {
  text: string;
  tags: string[];
  group: GroupId | null;
  /** Show only tracks without a place on the map. */
  unplaced: boolean;
  sort: Sort;
  /** The reference for the sort "Good next track". It stays the same while the person listens to the results. */
  after: TrackId | null;
  measure: Measure;
}

const START: Search = { text: '', tags: [], group: null, unplaced: false, sort: 'name', after: null, measure: 'energy' };
const SEARCH_KEY = 'musicky.explore';
/** The search stays the same after a different step and after a restart. */
const lastSearch = (): Search => ({ ...START, ...JSON.parse(localStorage.getItem(SEARCH_KEY) ?? '{}') });
const NOTHING: ReadonlySet<TrackId> = new Set();

const canPlay = (track: Track) => !track.missing;
const playDrops = (tracks: Track[]) => player.playDrops(tracks.filter(canPlay), (track) => load(track.id));

function playOrStop(track: Track) {
  const { playing, id } = player.state();
  if (playing && id === track.id) return player.stop();
  load(track.id);
  player.play(track);
}

export function Explore() {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const groups = useStore((s) => s.groups);
  const scope = useStore((s) => s.session.state.scope);
  const set = useStore((s) => s.session.state.set);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const [search, setSearch] = useState(lastSearch);
  const [selected, setSelected] = useState(NOTHING);
  const [pointed, setPointed] = useState<TrackId | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const change = useCallback((part: Partial<Search>) => setSearch((old) => ({ ...old, ...part })), []);
  useEffect(() => localStorage.setItem(SEARCH_KEY, JSON.stringify(search)), [search]);

  const text = useDeferredValue(search.text);
  const { tags, sort, measure } = search;
  const group = groups.some((g) => g.id === search.group) ? search.group : null;
  const after = byId.get(search.after ?? '') ?? null;

  const inFolders = useMemo(() => tracks.filter((t) => inScope(t, { ...EMPTY_SESSION, scope })), [tracks, scope]);
  const unplacedCount = useMemo(() => inFolders.filter((t) => t.x == null).length, [inFolders]);
  // When the map is ready, the filter for tracks without a place has no meaning.
  const unplaced = search.unplaced && unplacedCount > 0;
  const setTracks = useMemo(() => set.flatMap((item) => byId.get(item.id) ?? []), [set, byId]);
  const sorted = useMemo(() => sortTracks(inFolders, sort, after, setTracks), [inFolders, sort, after, setTracks]);
  const shown = useMemo(() => {
    const matches = matcher(text, tags);
    const fits = (t: Track) => (group == null || t.group === group) && (!unplaced || t.x == null) && matches(t);
    return new Set(inFolders.filter(fits).map((t) => t.id));
  }, [inFolders, text, tags, group, unplaced]);
  const found = useMemo(() => sorted.tracks.filter((t) => shown.has(t.id)), [sorted, shown]);
  const allTags = useMemo(() => tagsOf(inFolders), [inFolders]);
  const chosen = useMemo(() => {
    const inList = found.filter((t) => selected.has(t.id));
    return inList.length === selected.size ? inList : tracks.filter((t) => selected.has(t.id));
  }, [found, tracks, selected]);

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent) => {
      if (event.key !== '/' || (event.target as Element).closest('input, textarea, select, dialog')) return;
      event.preventDefault();
      field.current?.select();
    };
    addEventListener('keydown', focusSearch);
    return () => removeEventListener('keydown', focusSearch);
  }, []);

  const toggleChoice = (id: TrackId) => setSelected((old) => new Set(old.has(id) ? [...old].filter((other) => other !== id) : [...old, id]));
  const toggleGroup = (id: GroupId) => change({ group: id === group ? null : id });
  const toggleTag = (tag: string) => change({ tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] });
  const everything = () => change({ text: '', tags: [], group: null, unplaced: false });

  const drops = playing.playing && playing.mode === 'drops';
  const toPlay = chosen.length ? chosen : found;
  const surprise = () => {
    const pool = toPlay.filter((t) => canPlay(t) && t.id !== current);
    const track = pool[Math.floor(Math.random() * pool.length)];
    if (track) playOrStop(track);
  };

  if (!tracks.length)
    return (
      <div className="view explore-start">
        <h2>There is no music here yet</h2>
        <p>Choose a music folder. Musicky listens to the tracks and puts similar tracks near each other.</p>
        <button className="go" onClick={() => goTo('collect')}>Choose a folder</button>
      </div>
    );

  return (
    <div className="view two explore">
      <section className="well explore-map" aria-label="Sound map">
        <MapNotice unplaced={unplacedCount} total={inFolders.length} only={unplaced} onOnly={(only) => change({ unplaced: only })} />
        {unplacedCount < inFolders.length && (
          <SoundMap
            tracks={tracks}
            shown={shown}
            selected={selected}
            groups={groups}
            group={group}
            measure={measure}
            onMeasure={(m) => change({ measure: m })}
            pointed={pointed}
            onTrack={playOrStop}
            onGroup={toggleGroup}
            onChoose={toggleChoice}
            onSelect={(ids, add) => setSelected(new Set(add ? [...selected, ...ids] : ids))}
          />
        )}
      </section>

      <section className="explore-panel scroll" aria-label="Find tracks">
        <div className="explore-top">
          <div className="track-search">
            <IconSearch size={18} stroke={1.75} aria-hidden="true" />
            <input
              ref={field}
              type="search"
              aria-label="Search"
              placeholder="Artist, title, tag, 8A, 124-126"
              value={search.text}
              onChange={(event) => change({ text: event.target.value })}
              onKeyDown={(event) => event.key === 'ArrowDown' && document.querySelector<HTMLElement>('.results')?.focus()}
            />
          </div>
          <div className="row">
            <button className={chosen.length ? '' : 'go'} disabled={!drops && !toPlay.length} onClick={() => (drops ? player.stop() : playDrops(toPlay))}>
              {drops ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
              {drops ? 'Stop the drops' : 'Play the drops'}
            </button>
            <button disabled={!toPlay.length} onClick={surprise}><IconArrowsShuffle size={18} stroke={1.75} />Surprise me</button>
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="tag-filter scroll" role="group" aria-label="Tags">
            {allTags.map(({ tag, count: n }) => (
              <button key={tag} aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>{tag} <small>{n}</small></button>
            ))}
          </div>
        )}
        <Groups groups={groups} tracks={inFolders} chosen={group} onChoose={toggleGroup} />

        <div className="row result-head">
          <span role="status">{count(found.length, 'track')}</span>
          <label className="push" htmlFor="sort">Sort by</label>
          <select id="sort" value={sort} onChange={(event) => change({ sort: event.target.value as Sort, after: current })}>
            {Object.entries(SORTS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </div>
        {sort === 'next' && (
          <div className="row result-after">
            <small className="cut">{after ? `To play after ${after.title}` : 'Load a track into the deck first.'}</small>
            <button className="quiet push" disabled={current === after?.id} onClick={() => change({ after: current })}>Use the deck track</button>
          </div>
        )}
        {found.length ? (
          <Results
            found={found}
            fits={sorted.fits}
            selected={selected}
            onChoose={toggleChoice}
            onSelect={(ids) => setSelected(new Set(ids))}
            onPlay={playOrStop}
            onPlayDrops={(from) => playDrops(found.slice(found.indexOf(from)).filter((t) => t === from || !selected.size || selected.has(t.id)))}
            onPoint={setPointed}
          />
        ) : (
          <div className="stack no-result">
            <p>No track matches your search.</p>
            <div><button onClick={everything}>Show all tracks</button></div>
          </div>
        )}
        <SelectionBar chosen={chosen} tags={allTags.map((t) => t.tag)} onClear={() => setSelected(NOTHING)} />
      </section>
    </div>
  );
}
