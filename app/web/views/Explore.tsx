import { IconArrowsShuffle, IconChevronDown, IconPlayerPlayFilled, IconPlayerSkipForwardFilled, IconPlayerStopFilled, IconSearch, IconTag } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent as KeyPress } from 'react';
import type { Track, TrackId } from '../../core/types';
import { editing } from '../deck/editing';
import { isForView } from '../focus';
import { registerKeys } from '../Help';
import { ArtistHits } from '../artist';
import { player, usePlaying } from '../player';
import { load, useStore } from '../store';
import { usePad } from '../toggleTag';
import './Explore.css';
import { addTracks, play, playDrops, press } from './explore/actions';
import { Filters } from './explore/Filters';
import { useGroup } from './explore/Group';
import { SORTS, type Sort } from './explore/find';
import { MapNotice } from './explore/MapNotice';
import { NearBar, turnOn, Unmeasured } from './explore/Near';
import { OfferBar, OfferStrip } from './explore/Offers';
import { Pad } from './explore/Pad';
import { startSoundOnOpen } from './explore/padStart';
import { Results } from './explore/Results';
import { SelectionBar } from './explore/SelectionBar';
import { SoundMap } from './explore/SoundMap';
import { mixedOrder } from './explore/tour';
import { useListScroll } from './explore/useListScroll';
import { useSearch } from './explore/useSearch';
import { m } from '../words';

registerKeys('explore', [
  { keys: 'Up, Down', text: m.explore_key_step },
  { keys: 'Shift Up, Shift Down', text: m.explore_key_range },
  { keys: 'Enter', text: m.explore_key_add },
  { keys: '/', text: m.explore_key_search },
  { keys: 'S', text: m.explore_key_random },
  { keys: 'T', text: m.explore_key_pad },
  { keys: 'Escape', text: m.explore_key_escape },
  { keys: 'Q, W, E, R, T', text: m.explore_key_first_row, sometimes: true },
  { keys: 'A, S, D, F, G', text: m.explore_key_second_row, sometimes: true },
  { keys: 'Z, X, C, V, B', text: m.explore_key_third_row, sometimes: true },
]);

const NOTHING: ReadonlySet<TrackId> = new Set();

/** While the pad is open, the person hears each line that they go to. The sound stays in this song. */
function hear(track: Track) {
  load(track.id);
  player.play(track);
}
function hearOrStop(track: Track) {
  const { playing, id } = player.state();
  if (playing && id === track.id) player.stop();
  else hear(track);
}

export function Explore() {
  const tracks = useStore((s) => s.tracks);
  const current = useStore((s) => s.current);
  const playing = usePlaying();
  const { search, result, change, showAll } = useSearch();
  /** The chosen tracks, and if the list shows only them. */
  const [{ selected, only }, setChoice] = useState({ selected: NOTHING, only: false });
  const [pointed, setPointed] = useState<TrackId | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const pad = usePad();
  const { found, inFolders } = result;
  const { sort } = search;
  const mapIsEmpty = result.unplaced > 0 && result.unplaced === inFolders.length;

  const chosen = useMemo(() => {
    const inList = found.filter((t) => selected.has(t.id));
    return inList.length === selected.size ? inList : tracks.filter((t) => selected.has(t.id));
  }, [found, tracks, selected]);
  const listed = only && chosen.length ? found.filter((t) => selected.has(t.id)) : found;

  const choose = (ids: Iterable<TrackId>, onlyThese = only) => {
    const next = new Set(ids);
    setChoice({ selected: next, only: onlyThese && next.size > 0 });
  };
  const clearChoice = () => choose([]);
  const showOnly = (onlyThese: boolean) => choose(selected, onlyThese);
  const clearFilters = () => {
    showAll();
    showOnly(false);
  };
  const addChosen = (added: Track[]) => {
    addTracks(added);
    clearChoice();
  };
  const toggleChoice = (id: TrackId) => choose(selected.has(id) ? [...selected].filter((other) => other !== id) : [...selected, id]);

  const togglePad = () => {
    if (!search.pad) {
      editing.close();
      startSoundOnOpen();
    }
    change({ pad: !search.pad });
  };
  const onTrack = search.pad ? hearOrStop : press;

  const near = (way: 'next' | 'like') => {
    change(turnOn(way, chosen, current));
    // The start songs are not in the list of what sounds like them.
    if (way === 'like') clearChoice();
  };
  const order = (next: Sort) => (next === 'next' || next === 'like' ? near(next) : change({ sort: next }));
  const group = useGroup(found, chosen, (ids) => {
    choose(ids, true);
    if (!search.pad) togglePad();
    change({ pad: true });
  });
  /** The answer is below the filters, so they close. */
  const suggest = () => {
    change({ filterOpen: false });
    group.suggest();
  };
  const offer = result.offers.find((o) => o.word === search.offer);
  const answered = () => {
    change({ offer: null });
    clearChoice();
  };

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

  const newest = useRef({ surprise, togglePad });
  useEffect(() => void (newest.current = { surprise, togglePad }));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isForView(event)) return;
      if (event.key === '/') field.current?.select();
      else if (event.key.toLowerCase() === 's' && !event.repeat) newest.current.surprise();
      else if (event.key.toLowerCase() === 't' && !event.repeat) newest.current.togglePad();
      else return;
      event.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const { view, panel } = useListScroll(`${only} ${result.asked}`);

  return (
    <div className="explore-page">
      <div ref={view} className="view two explore">
        <section className="well explore-map" aria-label={m.explore_sound_map()}>
          <MapNotice unplaced={result.unplaced} total={inFolders.length} only={search.unplaced} onOnly={(only) => change({ unplaced: only })} />
          {!mapIsEmpty && (
            <SoundMap
              tracks={tracks}
              shown={result.shown}
              selected={selected}
              measure={search.measure}
              onMeasure={(measure) => change({ measure })}
              pointed={pointed}
              onTrack={onTrack}
              onChoose={toggleChoice}
              onSelect={(ids, add) => {
                choose(add ? [...selected, ...ids] : ids, true);
              }}
            />
          )}
        </section>

        <section ref={panel} className="explore-panel scroll" aria-label={m.explore_find_tracks()}>
          <div className="explore-top">
            <div className="track-search">
              <IconSearch size={18} stroke={1.75} aria-hidden="true" />
              <input
                ref={field}
                type="search"
                aria-label={m.explore_search()}
                placeholder={m.explore_search_example()}
                value={search.text}
                onChange={(event) => change({ text: event.target.value })}
                onKeyDown={goToFirst}
              />
            </div>
            <button className="pad-open" aria-pressed={search.pad} aria-keyshortcuts="T" title={m.explore_tag_title()} onClick={togglePad}>
              <IconTag size={18} stroke={1.75} />
              {m.explore_tag()}
            </button>
            <button
              className={chosen.length || offer ? 'drops' : 'go drops'}
              disabled={!drops && !toPlay.length}
              onPointerEnter={() => !drops && !isTour && toPlay.length && player.prepare(toPlay[0])}
              onClick={() => (drops ? player.stop() : playDrops(isTour ? mixedOrder(toPlay) : toPlay))}
            >
              {drops ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
              <span className="word">{drops ? m.explore_stop_drops() : m.explore_play_drops()}</span>
            </button>
            {drops ? (
              <button className="icon" aria-label={m.explore_next_drop()} title={m.explore_next_drop_title()} onClick={() => player.skipTo(1)}><IconPlayerSkipForwardFilled size={18} /></button>
            ) : (
              <button className="icon" aria-label={m.explore_random()} title={m.explore_random_title()} disabled={!toPlay.length} onClick={surprise}><IconArrowsShuffle size={18} stroke={1.75} /></button>
            )}

            <span className="result-count">
              <span role="status">{m.app_tracks({ count: listed.length })}</span>
              {result.untagged > 0 && !search.noTag && !search.filterOpen && (
                <button className="quiet" title={m.explore_untagged_title()} onClick={() => change({ noTag: true })}>{m.explore_no_tag()} <small>{result.untagged}</small></button>
              )}
            </span>
            <button className="filter-open" aria-expanded={search.filterOpen} aria-controls="filters" onClick={() => change({ filterOpen: !search.filterOpen })}>
              {m.explore_filter()} <IconChevronDown size={18} stroke={1.75} />
            </button>
            <select aria-label={m.explore_sort()} value={sort} onChange={(event) => order(event.target.value as Sort)}>
              {Object.entries(SORTS).map(([value, name]) => ((value === 'stars' && !result.stars) || (value === 'plays' && !result.plays) ? null : <option key={value} value={value}>{name()}</option>))}
            </select>
          </div>

          <ArtistHits text={search.text} />
          {!offer && <OfferStrip offers={result.offers} onOpen={(word) => change({ offer: word })} />}
          <Filters search={search} result={result} change={change} onClear={clearFilters} onSuggest={suggest} />
          {offer && <OfferBar key={offer.word} offer={offer} listed={found} chosen={chosen} onAnswered={answered} />}
          <NearBar search={search} starts={result.starts} change={change} onSwitch={near} />
          {group.line}
          {result.sound === 'unmeasured' ? (
            <Unmeasured text={m.explore_track_unmeasured()} />
          ) : result.sound === 'failed' ? (
            <div className="stack no-result">
              <p>{m.explore_sound_failed()}</p>
              <div><button onClick={result.loadAgain}>{m.app_try_again()}</button></div>
            </div>
          ) : result.sound === 'loading' ? null : listed.length ? (
            <Results
              found={listed}
              why={result.why}
              stats={sort === 'stars' || sort === 'plays'}
              notesUnplaced={!mapIsEmpty}
              selected={selected}
              onChoose={toggleChoice}
              onSelect={(ids) => choose(ids)}
              onPress={onTrack}
              onStep={search.pad ? hear : undefined}
              pad={pad}
              onAdd={addTracks}
              onPoint={setPointed}
            />
          ) : (
            <div className="stack no-result">
              <p>{result.hidden && search.text ? m.explore_no_match_here() : m.explore_no_match()}</p>
              <div><button onClick={clearFilters}>{result.hidden && search.text ? m.explore_show_library({ count: result.hidden }) : m.explore_show_all_tracks()}</button></div>
            </div>
          )}
          {!search.pad && <SelectionBar chosen={chosen} tags={result.tags.map((t) => t.tag)} only={only} onOnly={showOnly} onAdd={addChosen} onClear={clearChoice} main={!offer} />}
        </section>
      </div>
      {search.pad && <Pad listed={listed} chosen={chosen} only={only} onOnly={showOnly} onAdd={addChosen} onClear={clearChoice} onClose={togglePad} main={!offer} />}
    </div>
  );
}
