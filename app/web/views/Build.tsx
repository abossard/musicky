import { IconPlayerPlayFilled } from '@tabler/icons-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { graphOf } from '../../core/graph';
import { lengthOf, timesOf } from '../../core/route';
import { count, routeOf } from '../../core/session';
import type { TrackId } from '../../core/types';
import { useMedia } from '../deck/useMedia';
import { Dialog } from '../Dialog';
import { registerKeys } from '../Help';
import { attempt, notify } from '../notice';
import { usePlaying } from '../player';
import { act, getState, load, useStore } from '../store';
import './Build.css';
import { changesToCheck, inGoodOrder } from './build/arrange';
import { BuildHead, type Mode } from './build/BuildHead';
import { DraftForm } from './build/DraftForm';
import { EmptySet } from './build/EmptySet';
import { OfferDialog, OfferLine, useOffers } from './build/FileLinks';
import { ListView } from './build/ListView';
import { focusOn, goToSong, useWork } from './build/look';
import { keepFor, useLive } from './build/live/live';
import { LiveBar } from './build/live/LiveBar';
import { onRoute, trackList, tracksOf } from './build/order';
import { add } from './build/pairs';
import { deadEndsOf } from './build/river/content';
import { RIVER_KEYS } from './build/river/River';
import { RiverView } from './build/RiverView';
import { Evening } from './build/route/Evening';
import { RoutePanel } from './build/route/RoutePanel';
import { usePlanning } from './build/route/usePlanning';
import { openSteps } from './build/steps';
import type { Naming } from './build/SetList';
import { BUILD_KEYS, useBuildKeys } from './build/useBuildKeys';
import { LIST_KEYS } from './build/useSetEditor';
import { playLive } from './build/walk';
import { useWays } from './build/ways/useWays';
import { WaysPanel } from './build/ways/WaysPanel';

export function Build() {
  const empty = useStore((s) => !s.session.state.set.length);
  const offers = useOffers();
  const [answering, setAnswering] = useState(false);
  const show = () => setAnswering(true);
  const line = <OfferLine offers={offers.length} onShow={show} />;
  return (
    <>
      {empty ? <EmptySet notice={line} /> : <SetWork notice={line} offers={offers.length} onOffers={show} />}
      {answering && <OfferDialog offers={offers} onClose={() => setAnswering(false)} />}
    </>
  );
}

const MODE_KEY = 'musicky.build.mode';
const modeAtStart = (): Mode => (localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'river');

function SetWork({ notice, offers, onOffers }: { notice: ReactNode; offers: number; onOffers: () => void }) {
  const { id, state } = useStore((s) => s.session);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const pair = useStore((s) => s.change);
  const song = useWork((w) => w.song);
  const shaping = useWork((w) => w.shaping);
  const live = useLive((s) => s.live.is);
  const [mode, setMode] = useState(modeAtStart);
  const [wantedPage, setPage] = useState<'set' | 'after'>('set');
  const [naming, setNaming] = useState<Naming>(null);
  const [drafting, setDrafting] = useState(false);

  const route = useMemo(() => routeOf(state.set).map((s) => s.id), [state.set]);
  const inSet = useMemo(() => new Set(state.set.map((s) => s.id)), [state.set]);
  const songGraph = useMemo(() => graphOf(graph.links, inSet), [graph, inSet]);
  const stops = useMemo(() => timesOf(tracksOf(route, byId), graph), [route, byId, graph]);
  const { ends, isLinked } = useMemo(() => deadEndsOf({ phases: state.phases, set: state.set, tracks: byId, graph }), [state.phases, state.set, byId, graph]);
  const toHear = useMemo(() => openSteps(state, graph).length, [state, graph]);
  /** One part shows at a time, so the energy line of the list is not in view. */
  const isNarrow = useMedia('(max-width: 900px)');
  const page = isNarrow ? wantedPage : 'set';
  const planning = usePlanning(shaping, state, byId, songGraph);

  useEffect(() => keepFor(id), [id]);
  // A song that left the set has no focus.
  const present = song && (inSet.has(song) || pair) ? song : null;
  useEffect(() => {
    if (song && !present) focusOn(null);
  }, [song, present]);
  /** The song that goes on: the one in focus, or the last one of the route. */
  const after = byId.get(present ?? route.at(-1) ?? '');
  const ways = useWays(after, route, inSet);

  const show = (next: Mode, nextPage: 'set' | 'after') => {
    localStorage.setItem(MODE_KEY, next);
    setMode(next);
    setPage(nextPage);
  };
  const nextEnd = () => goToSong(ends[(ends.indexOf(present ?? '') + 1) % ends.length]);
  const hasWays = !planning && (mode === 'list' || present != null || page === 'after');
  useBuildKeys({ mode, after, ways: hasWays ? ways : null, nextEnd });
  useEffect(() => registerKeys('build', [...BUILD_KEYS, ...(mode === 'river' ? RIVER_KEYS : LIST_KEYS)]), [mode]);

  // The deck follows the sound from one song into the next one.
  const sound = usePlaying();
  const follows = sound.playing && (sound.mode === 'transition' || sound.mode === 'live') ? sound.id : null;
  useEffect(() => {
    if (follows) load(follows);
  }, [follows]);

  const places = useMemo(() => new Map(route.map((id, i) => [id, i + 1])), [route]);
  /** The songs are only collected: nobody put them into phases yet. */
  const [first] = state.set;
  const isPile = route.length >= state.phases.length && state.phases.length > 1 && state.set.every((s) => s.phase === first.phase);
  /** The next work: hear what nobody heard, then play. A panel or two songs in focus have their own main action. */
  const isFree = !isPile && !planning && !pair && live === 'off';
  return (
    <div className="view build" data-mode={mode} data-page={page}>
      <BuildHead
        songs={state.set.length}
        length={lengthOf(stops)}
        toHear={toHear}
        isMain={isFree && toHear > 0}
        deadEnds={isLinked ? ends.length : 0}
        mode={mode}
        page={page}
        inSet={inSet}
        offers={offers}
        onShow={show}
        onDeadEnd={nextEnd}
        onSong={(id, isNew) => {
          if (isNew) addSong(id, after?.id);
          goToSong(id);
        }}
        menu={{ order: putInGoodOrder, draft: () => setDrafting(true), copy: () => void attempt(copyList), phase: () => { show('list', 'set'); setNaming({ at: state.phases.length }); }, clear: () => act({ type: 'replaceSet', set: [] }), links: onOffers }}
      >
        <button className={isFree && !toHear ? 'go build-live' : 'build-live'} aria-label="Play live" title="Play the route by itself" disabled={!stops.length || live === 'on'} onClick={playLive}><IconPlayerPlayFilled size={18} /><span className="word">Play live</span></button>
      </BuildHead>
      {notice}
      {isPile && live === 'off' ? (
        <div className="build-pile">
          <p>All songs are in <strong>{first.phase}</strong>. Musicky can put them into all phases, in an order that fits.</p>
          <button className="go" onClick={putInGoodOrder}>Put in a good order</button>
        </div>
      ) : (
        <LiveBar byId={byId} graph={graph} route={route} />
      )}
      <div className="build-body" data-side={!!planning || hasWays || undefined}>
        {mode === 'river' ? <RiverView state={state} planning={planning} ways={present ? ways.map((w) => w.track.id) : NONE} song={present} /> : <ListView stops={stops} planning={planning} naming={naming} setNaming={setNaming} />}
        {planning ? (
          <RoutePanel planning={planning} byId={byId} graph={graph} route={route}>
            {(mode === 'river' || isNarrow) && <Evening state={state} byId={byId} graph={graph} focus={present} planning={planning} onSong={goToSong} onPhase={() => undefined} />}
          </RoutePanel>
        ) : (
          hasWays && after && <WaysPanel after={after} ways={ways} places={places} onClose={mode === 'river' ? () => goToSong(null) : undefined} />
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
  const { session: { state }, byId, graph } = getState();
  const present = onRoute(state);
  const set = inGoodOrder(present, byId, graph);
  act({ type: 'replaceSet', set: [...set, ...state.set.filter((s) => s.aside)] });
  notify(`${count(changesToCheck(set, byId), 'change')} to check in the new order. It was ${changesToCheck(present.set, byId)}.`);
}

