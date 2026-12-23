import { useSyncExternalStore } from 'react';
import { barTime } from '../../../../core/bars';
import type { Change } from '../../../../core/change';
import { routeOf } from '../../../../core/session';
import type { Track, TrackId } from '../../../../core/types';
import { notify } from '../../../notice';
import { player } from '../../../player';
import { livePieces } from '../../../player/plan';
import { getState } from '../../../store';
import { samePair, type Pair } from '../steps';
import { next, OFF, wayFrom, type Live, type LiveEvent } from './machine';
import { m } from '../../../words';

/** The change that comes next, or that plays now. */
export interface ComingChange extends Pair {
  change: Change;
}

interface Stage {
  live: Live;
  coming: ComingChange | null;
}

let stage: Stage = { live: OFF, coming: null };
/** The next bar where the sound asks for the way. While a change plays, it is in the second song. */
let ahead: { track: Track; bar: number } | null = null;
let onComing: (pair: Pair) => void = () => undefined;
/** The live mode belongs to the route of one session. */
let session = 0;
const listeners = new Set<() => void>();
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useLive = <R>(select: (s: Stage) => R): R => useSyncExternalStore(subscribe, () => select(stage));
export const isLive = () => stage.live.is === 'on';
export const playsNow = (id: TrackId) => stage.live.is === 'on' && stage.live.trail.at(-1) === id;

const wayAt = ({ track, bar }: { track: Track; bar: number }) => {
  const { session: { id, state }, byId, graph } = getState();
  return id === session ? wayFrom(stage.live, track, bar, { route: routeOf(state.set).map((s) => s.id), byId, graph }) : null;
};

function show(live: Live, coming: ComingChange | null) {
  const isNew = coming && !samePair(coming, stage.coming);
  stage = { live, coming };
  listeners.forEach((f) => f());
  if (isNew) onComing(coming);
}

/** The change that is in view: the one that plays, until its second song took over. After that, the next one. */
export function refresh() {
  const { live, coming } = stage;
  if (live.is !== 'on' || !ahead) return show(live, null);
  if (ahead.track.id !== live.trail.at(-1)) return show(live, coming);
  const way = wayAt(ahead);
  show(live, way && { from: ahead.track.id, to: way.into.id, change: way.change });
}

function send(event: LiveEvent) {
  stage = { ...stage, live: next(stage.live, event) };
  refresh();
}

/** Play the route from this song on. `onChange` hears about each new pair of songs. */
export function start(track: Track, onChange: (pair: Pair) => void) {
  onComing = onChange;
  session = getState().session.id;
  ahead = { track, bar: 0 };
  stage = { live: OFF, coming: null };
  send({ type: 'start', song: track.id });
  player.playLive(track, 0, {
    way(song, bar) {
      const way = wayAt({ track: song, bar });
      ahead = livePieces({ track: song, bar, at: 0, rate: 1 }, way).next;
      if (way && way.change.out <= bar) show(stage.live, { from: song.id, to: way.into.id, change: way.change });
      else refresh();
      return way;
    },
    onTrack: (song) => send({ type: 'enters', song: song.id }),
    onLost(song) {
      notify(m.build_live_skipped({ title: song.title }), true);
      send({ type: 'lost', song: song.id });
    },
    onEnd: () => send({ type: 'stop' }),
  });
  // The browser can say no to the sound.
  if (!player.state().playing) send({ type: 'stop' });
}

/** Another sound took the place of the live mode. */
player.subscribe(() => {
  const { playing, mode } = player.state();
  if (isLive() && !(playing && mode === 'live')) send({ type: 'stop' });
});

/** This song comes at the next phrase. */
export const take = (id: TrackId) => send({ type: 'take', song: id });

export function stop() {
  player.stop();
  send({ type: 'stop' });
}

export const close = () => send({ type: 'close' });

/** The person works on this session now. The live mode of a different one ends. */
export function keepFor(id: number) {
  if (stage.live.is === 'off' || id === session) return;
  stop();
  close();
}

/** Seconds until the next song comes in. Null: there is no next song, or it is in already. */
export function secondsLeft(): number | null {
  const { live, coming } = stage;
  const from = coming && getState().byId.get(coming.from);
  if (live.is !== 'on' || !from || player.state().id !== from.id) return null;
  const left = barTime(from.grid, coming.change.out) - player.time();
  return left > 0 ? left : null;
}

