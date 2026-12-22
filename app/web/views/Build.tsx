import { IconPlayerPlayFilled } from '@tabler/icons-react';
import { useDeferredValue, useEffect, useEffectEvent, useMemo, useState } from 'react';
import { graphOf, waysOn, type Graph } from '../../core/graph';
import { lengthOf, timesOf } from '../../core/route';
import { apply, count, inScope, routeOf } from '../../core/session';
import type { SessionState, Track, TrackId } from '../../core/types';
import { Dialog } from '../Dialog';
import { registerKeys } from '../Help';
import { attempt, notify } from '../notice';
import { usePlaying } from '../player';
import { playOrStop } from '../playOrStop';
import { act, getState, load, useStore } from '../store';
import './Build.css';
import { changesToCheck, inGoodOrder } from './build/arrange';
import { BuildHead, type Mode } from './build/BuildHead';
import { DraftForm } from './build/DraftForm';
import { EmptySet } from './build/EmptySet';
import { ListView } from './build/ListView';
import { isLive, keepFor, useLive } from './build/live/live';
import { LiveBar } from './build/live/LiveBar';
import { onRoute, trackList } from './build/order';
import { deadEndsOf } from './build/river/content';
import { River, RIVER_KEYS } from './build/river/River';
import { Evening } from './build/route/Evening';
import { createPlanning, usePlan, type Planning, type Songs } from './build/route/planning';
import { RoutePanel } from './build/route/RoutePanel';
import type { Naming } from './build/SetList';
import { BUILD_KEYS, useBuildKeys } from './build/useBuildKeys';
import { LIST_KEYS } from './build/useSetEditor';
import { WaysPanel } from './build/ways/WaysPanel';
import { add, focusOf, focusOn, link, playLive, setFocus, songNow, useWork } from './build/work';

export function Build() {
  const empty = useStore((s) => !s.session.state.set.length);
  return empty ? <EmptySet /> : <SetWork />;
}

const MODE_KEY = 'musicky.build.mode';
const modeAtStart = (): Mode => (localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'river');

function SetWork() {
  const { id, name, state } = useStore((s) => s.session);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const pair = useStore((s) => s.change);
  const song = useWork((w) => w.song);
  const shaping = useWork((w) => w.shaping);
  const plays = useLive((s) => s.live.is === 'on');
  const [mode, setMode] = useState(modeAtStart);
  const [page, setPage] = useState<'set' | 'after'>('set');
  const [naming, setNaming] = useState<Naming>(null);
  const [drafting, setDrafting] = useState(false);

  const route = useMemo(() => routeOf(state.set).map((s) => s.id), [state.set]);
  const inSet = useMemo(() => new Set(state.set.map((s) => s.id)), [state.set]);
  const songGraph = useMemo(() => graphOf(graph.links, inSet), [graph, inSet]);
  const stops = useMemo(() => timesOf(tracksOf(route, byId), graph), [route, byId, graph]);
  const ends = useMemo(() => deadEndsOf({ phases: state.phases, set: state.set, tracks: byId, graph }), [state.phases, state.set, byId, graph]);
  const planning = usePlanning(shaping, state, byId, songGraph);

  useEffect(() => keepFor(id), [id]);
  // A song that left the set has no focus.
  const present = song && (inSet.has(song) || pair) ? song : null;
  useEffect(() => {
    if (song && !present) focusOn(null);
  }, [song, present]);
  const after = byId.get(songNow(present, route) ?? '');
  const ways = useWays(after, route, inSet);

  const show = (next: Mode, nextPage: 'set' | 'after') => {
    localStorage.setItem(MODE_KEY, next);
    setMode(next);
    setPage(nextPage);
  };
  const nextEnd = () => setFocus({ is: 'song', song: ends[(ends.indexOf(present ?? '') + 1) % ends.length] });
  useBuildKeys({ mode, after, ways, nextEnd });
  useEffect(() => registerKeys('build', [...BUILD_KEYS, ...(mode === 'river' ? RIVER_KEYS : LIST_KEYS)]), [mode]);

  // The deck follows the sound from one song into the next one.
  const sound = usePlaying();
  const follows = sound.playing && (sound.mode === 'transition' || sound.mode === 'live') ? sound.id : null;
  useEffect(() => {
    if (follows) load(follows);
  }, [follows]);

  const places = useMemo(() => new Map(route.map((id, i) => [id, i + 1])), [route]);
  const hasWays = mode === 'list' || present != null || page === 'after';
  return (
    <div className="view build" data-mode={mode} data-page={page}>
      <BuildHead
        name={name}
        songs={state.set.length}
        length={lengthOf(stops)}
        deadEnds={ends.length}
        mode={mode}
        page={page}
        inSet={inSet}
        onShow={show}
        onDeadEnd={nextEnd}
        onSong={(id, isNew) => {
          if (isNew) addSong(id, after?.id);
          setFocus({ is: 'song', song: id });
        }}
        menu={{ order: putInGoodOrder, draft: () => setDrafting(true), copy: () => void attempt(copyList), phase: () => { show('list', 'set'); setNaming({ at: state.phases.length }); }, clear: () => act({ type: 'replaceSet', set: [] }) }}
      >
        <button className="build-live" aria-label="Play live" title="Play the route by itself" disabled={!stops.length || plays} onClick={playLive}><IconPlayerPlayFilled size={18} /><span className="word">Play live</span></button>
      </BuildHead>
      <LiveBar byId={byId} graph={graph} route={route} />
      <div className="build-body" data-side={shaping || hasWays || undefined}>
        {mode === 'river' ? <RiverView state={state} planning={planning} ways={present ? ways.map((w) => w.track.id) : NONE} song={present} /> : <ListView stops={stops} planning={planning} naming={naming} setNaming={setNaming} />}
        {planning ? (
          <RoutePanel planning={planning} byId={byId} graph={graph} route={route}>
            {mode === 'river' && <Evening state={state} byId={byId} graph={graph} focus={present} planning={planning} onSong={(id) => setFocus({ is: 'song', song: id })} onPhase={() => undefined} />}
          </RoutePanel>
        ) : (
          hasWays && after && <WaysPanel after={after} ways={ways} places={places} onClose={mode === 'river' ? () => setFocus({ is: 'all' }) : undefined} />
        )}
      </div>
      {drafting && (
        <Dialog title="Draft a new set" onClose={() => setDrafting(false)}>
          <div className="stack">
            <p>The new set replaces the {count(state.set.length, 'song')} that you have now. To go back, use Undo.</p>
            <DraftForm
              onDone={() => {
                focusOn(null);
                setDrafting(false);
              }}
            />
          </div>
        </Dialog>
      )}
    </div>
  );
}

const NONE: TrackId[] = [];
const tracksOf = (ids: TrackId[], byId: ReadonlyMap<TrackId, Track>) => ids.flatMap((id) => byId.get(id) ?? []);

/** The songs that can come after this one. The set reacts at once to each key, and this list follows a moment later. */
function useWays(after: Track | undefined, route: TrackId[], inSet: ReadonlySet<TrackId>) {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const scope = useStore((s) => s.session.state.scope);
  const energy = useWork((w) => w.energy);
  const from = useDeferredValue(after);
  const library = useMemo(() => tracks.filter((t) => inScope(t, { scope })), [tracks, scope]);
  return useMemo(
    () => (from ? waysOn(from, { graph, set: tracksOf([...inSet], byId), library, played: tracksOf(route.slice(0, route.indexOf(from.id) + 1), byId), energy }) : []),
    [from, graph, inSet, byId, library, route, energy],
  );
}

/** The wish and the route while the person shapes them. Null when they do not. */
function usePlanning(shaping: boolean, state: SessionState, byId: ReadonlyMap<TrackId, Track>, graph: Graph): Planning | null {
  const { phases, set, wish } = state;
  // The songs and their phases stay while only the route changes, so the planner does not prepare them again.
  const key = set.map((s) => `${s.id} ${phases.indexOf(s.phase)}`).toSorted().join();
  const songs = useMemo((): Songs => {
    const phaseOf = new Map(key.split(',').map((entry): [TrackId, number] => [entry.slice(0, entry.lastIndexOf(' ')), Number(entry.slice(entry.lastIndexOf(' ') + 1))]));
    return { pool: tracksOf([...phaseOf.keys()], byId), graph, phaseOf };
  }, [key, byId, graph]);
  return useMemo(() => (shaping ? createPlanning(wish, () => songs, keepRoute) : null), [shaping, wish, songs]);
}

function keepRoute(wish: SessionState['wish'], ids: TrackId[]) {
  const { state } = getState().session;
  if (routeOf(state.set).map((s) => s.id).join() === ids.join()) notify('This is the best route for this length and this energy.');
  act({ type: 'together', name: `find a route of ${count(ids.length, 'song')}`, actions: [{ type: 'wish', wish }, { type: 'route', ids }] });
}

interface RiverViewProps {
  state: SessionState;
  planning: Planning | null;
  ways: TrackId[];
  song: TrackId | null;
}

function RiverView({ state, planning, ways, song }: RiverViewProps) {
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const pair = useStore((s) => s.change);
  const [chosen, setChosen] = useState<ReadonlySet<TrackId>>(new Set());
  const plan = usePlan(planning ?? NO_PLANNING);
  const set = useMemo(() => (planning && plan.route ? apply(state, { type: 'route', ids: plan.route }).set : state.set), [state, planning, plan.route]);
  const focus = useMemo(() => focusOf(song, pair), [song, pair]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented || (event.target as HTMLElement).matches('input, textarea') || document.querySelector('dialog[open]')) return;
    const ids = chosen.size ? [...chosen] : song ? [song] : [];
    if (!ids.length) return;
    if (event.key === 'Delete' || event.key === 'Backspace') act({ type: 'remove', ids });
    else if (event.key === 'a') act({ type: 'aside', ids, aside: ids.some((id) => state.set.some((s) => s.id === id && !s.aside)) });
    else return;
    event.preventDefault();
    setChosen(new Set());
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', listen);
    return () => removeEventListener('keydown', listen);
  }, []);

  return (
    <River
      phases={state.phases}
      set={set}
      tracks={byId}
      graph={graph}
      focus={focus}
      ways={ways}
      chosen={chosen}
      wish={planning ? plan.wish.energy : state.wish.energy}
      onFocus={setFocus}
      onOpen={(id) => !isLive() && playOrStop(byId.get(id)!)}
      onLink={(from, to) => link({ from, to })}
      onMove={(ids, landing, aside) => act({ type: 'move', ids, ...landing, aside: aside || undefined })}
      onChoose={(ids) => setChosen(new Set(ids))}
      onWish={planning ? (energy, isDone) => planning.shape({ energy }, isDone) : undefined}
    />
  );
}

const EMPTY_PLAN = { wish: { minutes: 0, energy: [] }, route: null };
const NO_PLANNING: Planning = { now: () => EMPTY_PLAN, subscribe: () => () => undefined, shape() {}, another() {} };

/** After the song that goes on, or as the first song. */
function addSong(id: TrackId, after: TrackId | undefined) {
  if (after) add(after, id);
  else act({ type: 'add', ids: [id] });
}

async function copyList() {
  const { session, byId } = getState();
  await navigator.clipboard.writeText(trackList(session.name, onRoute(session.state), byId));
  notify('The track list is in the clipboard.');
}

function putInGoodOrder() {
  const { session: { state }, byId } = getState();
  const present = onRoute(state);
  const set = inGoodOrder(present, byId);
  act({ type: 'replaceSet', set: [...set, ...state.set.filter((s) => s.aside)] });
  notify(`${count(changesToCheck(set, byId), 'change')} to check in the new order. It was ${changesToCheck(present.set, byId)}.`);
}

