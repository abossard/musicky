import { IconArrowsShuffle, IconPlayerPlayFilled, IconPlayerStopFilled, IconSearch } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { count } from '../../core/session';
import type { GroupId, Track, TrackId } from '../../core/types';
import { registerKeys } from '../Help';
import { player, usePlaying } from '../player';
import { goTo, load, useStore } from '../store';
import './Explore.css';
import { SORTS, type Sort } from './explore/find';
import { Groups } from './explore/Groups';
import { MapNotice } from './explore/MapNotice';
import { Results } from './explore/Results';
import { SelectionBar } from './explore/SelectionBar';
import { SoundMap } from './explore/SoundMap';
import { useSearch } from './explore/useSearch';

registerKeys('explore', [
  { keys: 'Up, Down', text: 'Go to the track before or after. It plays if a track plays now.' },
  { keys: 'Shift Up, Shift Down', text: 'Choose more tracks' },
  { keys: 'Enter', text: 'Add the track or the chosen tracks to the set' },
  { keys: '/', text: 'Search' },
  { keys: 'Escape', text: 'Clear the choice of tracks' },
]);

const NOTHING: ReadonlySet<TrackId> = new Set();

const playDrops = (tracks: Track[]) => player.playDrops(tracks, (track) => load(track.id));

function playOrStop(track: Track) {
  const { playing, id } = player.state();
  if (playing && id === track.id) return player.stop();
  load(track.id);
  player.play(track);
}

export function Explore() {
  const tracks = useStore((s) => s.tracks);
  const groups = useStore((s) => s.groups);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const { search, result, change, showAll } = useSearch();
  const [selected, setSelected] = useState(NOTHING);
  const [pointed, setPointed] = useState<TrackId | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const { found, inFolders, after } = result;
  const { group, sort } = search;
  const mapIsEmpty = result.unplaced > 0 && result.unplaced === inFolders.length;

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
  const filters = [...result.tags, ...result.genres];
  const toggleTag = (tag: string) => change({ tags: search.tags.includes(tag) ? search.tags.filter((t) => t !== tag) : [...search.tags, tag] });

  const drops = playing.playing && playing.mode === 'drops';
  const toPlay = chosen.length ? chosen : found;
  const surprise = () => {
    const pool = toPlay.filter((t) => !t.missing && t.id !== current);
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
        <MapNotice unplaced={result.unplaced} total={inFolders.length} only={search.unplaced} onOnly={(only) => change({ unplaced: only })} />
        {!mapIsEmpty && (
          <SoundMap
            tracks={tracks}
            shown={result.shown}
            selected={selected}
            groups={groups}
            group={group}
            measure={search.measure}
            onMeasure={(measure) => change({ measure })}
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

        {filters.length > 0 && (
          <div className="tag-filter scroll" role="group" aria-label="Tags and genres">
            {filters.map(({ tag, count: n }) => (
              <button key={tag} aria-pressed={search.tags.includes(tag)} onClick={() => toggleTag(tag)}>{tag} <small>{n}</small></button>
            ))}
          </div>
        )}
        <Groups groups={groups} tracks={inFolders} chosen={group} onChoose={toggleGroup} open={search.groupsOpen} onOpen={(groupsOpen) => change({ groupsOpen })} />

        <div className="row result-head">
          <span role="status">{count(found.length, 'track')}</span>
          {result.copies > 0 && <small title="Two files with the same name and length show as one track. The step Collect lists them.">without {count(result.copies, 'copy', 'copies')}</small>}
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
            fits={result.fits}
            notesUnplaced={!mapIsEmpty}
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
            <div><button onClick={showAll}>Show all tracks</button></div>
          </div>
        )}
        <SelectionBar chosen={chosen} tags={result.tags.map((t) => t.tag)} onClear={() => setSelected(NOTHING)} />
      </section>
    </div>
  );
}
