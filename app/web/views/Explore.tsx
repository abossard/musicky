import { IconArrowsShuffle, IconChevronDown, IconPlayerPlayFilled, IconPlayerSkipForwardFilled, IconPlayerStopFilled, IconSearch } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyPress } from 'react';
import { count } from '../../core/session';
import type { GroupId, TrackId } from '../../core/types';
import { registerKeys } from '../Help';
import { ArtistHits } from '../artist';
import { player, usePlaying } from '../player';
import { goTo, useStore } from '../store';
import './Explore.css';
import { addTracks, play, playDrops, press } from './explore/actions';
import { Filters } from './explore/Filters';
import { SORTS, type Sort } from './explore/find';
import { MapNotice } from './explore/MapNotice';
import { Results } from './explore/Results';
import { SelectionBar } from './explore/SelectionBar';
import { SoundMap } from './explore/SoundMap';
import { mixedOrder } from './explore/tour';
import { useListScroll } from './explore/useListScroll';
import { useSearch } from './explore/useSearch';

registerKeys('explore', [
  { keys: 'Up, Down', text: 'Go to the track before or after. It plays if a track plays now.' },
  { keys: 'Shift Up, Shift Down', text: 'Choose more tracks' },
  { keys: 'Enter', text: 'Add the track or the chosen tracks to the set' },
  { keys: '/', text: 'Search. Then Enter plays the first track.' },
  { keys: 'S', text: 'Play the drop of a random track from the list' },
  { keys: 'Escape', text: 'Clear the choice of tracks' },
]);

const NOTHING: ReadonlySet<TrackId> = new Set();

export function Explore() {
  const tracks = useStore((s) => s.tracks);
  const groups = useStore((s) => s.groups);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const { search, result, change, showAll } = useSearch();
  const [selected, setSelected] = useState(NOTHING);
  const [onlyChosen, setOnlyChosen] = useState(false);
  const [pointed, setPointed] = useState<TrackId | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const { found, inFolders, after } = result;
  const { group, sort } = search;
  const mapIsEmpty = result.unplaced > 0 && result.unplaced === inFolders.length;

  const chosen = useMemo(() => {
    const inList = found.filter((t) => selected.has(t.id));
    return inList.length === selected.size ? inList : tracks.filter((t) => selected.has(t.id));
  }, [found, tracks, selected]);
  const listed = onlyChosen && chosen.length ? found.filter((t) => selected.has(t.id)) : found;

  const choose = (ids: Iterable<TrackId>) => setSelected(new Set(ids));
  const clearChoice = () => {
    choose([]);
    setOnlyChosen(false);
  };
  const clearFilters = () => {
    showAll();
    setOnlyChosen(false);
  };
  const toggleChoice = (id: TrackId) => choose(selected.has(id) ? [...selected].filter((other) => other !== id) : [...selected, id]);
  const toggleGroup = (id: GroupId) => change({ group: id === group ? null : id });

  const drops = playing.playing && playing.mode === 'drops';
  const toPlay = chosen.length ? chosen : found;
  /** The person made no order and no small choice: then the drops give a tour of the music. */
  const isTour = sort === 'name' && !search.text && !chosen.length;
  const surprise = () => {
    const pool = toPlay.filter((t) => !t.missing && t.id !== current);
    if (pool.length) play(pool[Math.floor(Math.random() * pool.length)]);
  };
  /** From the search field to the first track of the result. */
  const goToFirst = (event: KeyPress) => {
    if (!listed.length || (event.key !== 'ArrowDown' && event.key !== 'Enter')) return;
    event.preventDefault();
    play(listed[0]);
    document.querySelector<HTMLElement>('.results')?.focus({ preventScroll: true });
  };

  const newestSurprise = useRef(surprise);
  useEffect(() => void (newestSurprise.current = surprise));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || (event.target as Element).closest('input, textarea, select, dialog')) return;
      if (event.key === '/') field.current?.select();
      else if (event.key.toLowerCase() === 's' && !event.repeat) newestSurprise.current();
      else return;
      event.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const { view, panel } = useListScroll(JSON.stringify([search.text, search.tags, group, sort, result.folders, onlyChosen]));

  if (!tracks.length)
    return (
      <div className="view explore-start">
        <h2>There is no music here yet</h2>
        <p>Choose a music folder. Musicky listens to the tracks and puts similar tracks near each other.</p>
        <button className="go" onClick={() => goTo('collect')}>Choose a folder</button>
      </div>
    );

  return (
    <div ref={view} className="view two explore">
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
            onTrack={press}
            onGroup={toggleGroup}
            onChoose={toggleChoice}
            onSelect={(ids, add) => {
              choose(add ? [...selected, ...ids] : ids);
              setOnlyChosen(true);
            }}
          />
        )}
      </section>

      <section ref={panel} className="explore-panel scroll" aria-label="Find tracks">
        <div className="explore-top">
          <div className="track-search">
            <IconSearch size={18} stroke={1.75} aria-hidden="true" />
            <input
              ref={field}
              type="search"
              aria-label="Search"
              placeholder="Artist, 8A, 124-126"
              value={search.text}
              onChange={(event) => change({ text: event.target.value })}
              onKeyDown={goToFirst}
            />
          </div>
          <button
            className={chosen.length ? 'drops' : 'go drops'}
            disabled={!drops && !toPlay.length}
            onPointerEnter={() => !drops && !isTour && toPlay.length && player.prepare(toPlay[0])}
            onClick={() => (drops ? player.stop() : playDrops(isTour ? mixedOrder(toPlay) : toPlay))}
          >
            {drops ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
            <span className="word">{drops ? 'Stop the drops' : 'Play the drops'}</span>
          </button>
          {drops ? (
            <button className="icon" aria-label="Next drop" title="Next drop (right key)" onClick={() => player.skipTo(1)}><IconPlayerSkipForwardFilled size={18} /></button>
          ) : (
            <button className="icon" aria-label="Surprise me" title="Surprise me: play a random track (S)" disabled={!toPlay.length} onClick={surprise}><IconArrowsShuffle size={18} stroke={1.75} /></button>
          )}

          <span className="result-count" role="status">{count(listed.length, 'track')}</span>
          <button className="filter-open" aria-expanded={search.filterOpen} aria-controls="filters" onClick={() => change({ filterOpen: !search.filterOpen })}>
            Filter <IconChevronDown size={18} stroke={1.75} />
          </button>
          <select aria-label="Order" value={sort} onChange={(event) => change({ sort: event.target.value as Sort, after: current })}>
            {Object.entries(SORTS).map(([value, name]) => <option key={value} value={value}>{name}</option>)}
          </select>
        </div>

        <ArtistHits text={search.text} />
        <Filters groups={groups} search={search} result={result} change={change} onGroup={toggleGroup} onClear={clearFilters} />
        {sort === 'next' && (
          <div className="row result-after">
            <small className="cut">{after ? `To play after ${after.title}` : 'Load a track into the deck first.'}</small>
            <button className="quiet push" disabled={current === after?.id} onClick={() => change({ after: current })}>Use the deck track</button>
          </div>
        )}
        {listed.length ? (
          <Results
            found={listed}
            fits={result.fits}
            notesUnplaced={!mapIsEmpty}
            selected={selected}
            onChoose={toggleChoice}
            onSelect={choose}
            onPress={press}
            onAdd={addTracks}
            onPoint={setPointed}
          />
        ) : (
          <div className="stack no-result">
            <p>{result.hidden && search.text ? 'No track matches your search here.' : 'No track matches.'}</p>
            <div><button onClick={clearFilters}>{result.hidden && search.text ? `Show ${count(result.hidden, 'track')} from all music` : 'Show all tracks'}</button></div>
          </div>
        )}
        <SelectionBar
          chosen={chosen}
          tags={result.tags.map((t) => t.tag)}
          only={onlyChosen}
          onOnly={setOnlyChosen}
          onAdd={(added) => {
            addTracks(added);
            clearChoice();
          }}
          onClear={clearChoice}
        />
      </section>
    </div>
  );
}
