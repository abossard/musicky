import { useSyncExternalStore } from 'react';
import { newLink, type Link } from '../../../core/graph';
import { count, routeOf } from '../../../core/session';
import type { Action, OneAction, TrackId } from '../../../core/types';
import { notify } from '../../notice';
import { player } from '../../player';
import { act, getState, load, lookAt } from '../../store';
import * as live from './live/live';
import type { Focus } from './river/focus';
import { addAfter, goThere, linkAndGoOn, openSteps, samePair, type Pair } from './steps';

/* What the person looks at in Build, and what they do with it. The river, the list, the ways and the change all use this. The pair in focus is `change` in the store. */

export type Energy = 'calmer' | 'same' | 'more';

interface Work {
  /** The song in focus. Null: the last song of the route is the one that goes on. */
  song: TrackId | null;
  energy: Energy;
  /** The person goes through the changes that nobody heard yet. `done` counts them. */
  tour: { done: number } | null;
  /** The person makes a route: its length and its energy line are open. */
  shaping: boolean;
}

let work: Work = { song: null, energy: 'same', tour: null, shaping: false };
const listeners = new Set<() => void>();

function update(change: Partial<Work>) {
  work = { ...work, ...change };
  listeners.forEach((f) => f());
}

const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
export const useWork = <R>(select: (w: Work) => R): R => useSyncExternalStore(subscribe, () => select(work));

const trackOf = (id: TrackId | null | undefined) => getState().byId.get(id ?? '');
const linkOf = ({ from, to }: Pair) => getState().graph.link(from, to);
const routeIds = () => routeOf(getState().session.state.set).map((s) => s.id);

/** The song that goes on: the one in focus, or the last one of the route. */
export const songNow = (song: TrackId | null, route: TrackId[]) => song ?? route.at(-1) ?? null;

/** The river has one focus for a song and for a way out of it. */
export const focusOf = (song: TrackId | null, pair: Pair | null): Focus =>
  pair && pair.from === song ? { is: 'way', ...pair } : song ? { is: 'song', song } : { is: 'all' };

export function setFocus(focus: Focus) {
  if (focus.is === 'way') return hear({ from: focus.from, to: focus.to }, focus.from);
  lookAt(null);
  update({ song: focus.is === 'song' ? focus.song : null, tour: null });
  if (focus.is === 'song') load(focus.song);
}

/** Only the focus moves. The view that moves it knows what sounds. */
export function focusOn(song: TrackId | null) {
  if (song === work.song) return;
  if (getState().change) lookAt(null);
  update({ song, tour: null });
}

export const setEnergy = (energy: Energy) => update({ energy });

/** Open or close the wish for the route. The person looks at the full route then, not at one song. */
export function shape(shaping: boolean) {
  if (shaping) lookAt(null);
  update({ shaping, ...(shaping && { song: null, tour: null }) });
}

/** Put the pair in focus and play how one song goes into the other one. In the live mode, the song that plays goes there at the next phrase. */
export function hear(pair: Pair, song: TrackId | null = work.song) {
  if (live.playsNow(pair.from)) return live.take(pair.to);
  update({ song });
  lookAt(pair);
  if (!live.isLive()) play(pair);
}

/** Play the route by itself, from the song in focus or from its start. The focus goes with the music, until the person looks at a different song. */
export function playLive() {
  const route = routeIds();
  const first = trackOf(work.song && route.includes(work.song) ? work.song : route[0]);
  if (!first) return;
  let last = work.song;
  live.start(first, (pair) => {
    if (work.song === last) {
      update({ song: pair.from, tour: null });
      lookAt(pair);
      last = pair.from;
    }
  });
}

function play(pair: Pair) {
  const [from, to] = [trackOf(pair.from), trackOf(pair.to)];
  if (from && to) player.playTransition(from, to, linkOf(pair));
}

const soundsLike = ({ from, to }: Pair) => {
  const { playing, mode, id } = player.state();
  return playing && (mode === 'transition' || mode === 'live') && (id === from || id === to);
};

/** Hear the pair in focus, or stop it. */
export function hearOrStop(pair: Pair) {
  if (live.isLive()) live.stop();
  else if (soundsLike(pair)) player.stop();
  else play(pair);
}

/** Is there a pair in focus? The deck shows it again when it goes away. */
export function closeChange() {
  lookAt(null);
  update({ tour: null });
}

const nameOf = (id: TrackId) => trackOf(id)?.title ?? 'a song';

/** Change something about the link. Without a link, this makes one. */
export function changeLink(pair: Pair, change: Partial<Omit<Link, 'from' | 'to'>>) {
  const hears = !live.isLive() && soundsLike(pair);
  act({ type: 'link', link: { ...(linkOf(pair) ?? newLink(pair.from, pair.to)), ...change } });
  if (hears && ('out' in change || 'in' in change || 'bars' in change)) play(pair);
}

export function toggleLink(pair: Pair) {
  if (linkOf(pair)) act({ type: 'unlink', ...pair });
  else link(pair);
}

/** Link two songs. A new one comes into the set. The change between them is in focus, without a sound. */
export function link(pair: Pair) {
  const { session: { state }, graph } = getState();
  const isNew = !state.set.some((s) => s.id === pair.to);
  const made: OneAction = { type: 'link', link: graph.link(pair.from, pair.to) ?? newLink(pair.from, pair.to) };
  act(isNew ? { type: 'together', name: `link ${nameOf(pair.from)} into ${nameOf(pair.to)}`, actions: [addAfter(state, pair.from, pair.to, true), made] } : made);
  if (!samePair(getState().change, pair)) {
    lookAt(pair);
    update({ song: pair.from });
  }
}

/** The route goes from one song of the pair directly into the other one. */
export function route(pair: Pair) {
  const before = routeIds().length;
  const action = goThere(getState().session.state, pair);
  if (!action) return;
  act(action);
  const gone = before - routeIds().length;
  notify(gone > 0 ? `The route goes there. ${count(gone, 'song goes', 'songs go')} aside.` : 'The route goes there.');
}

/** Link the pair and go on: into the second song, or to the next change that nobody heard. */
export function goOn(pair: Pair) {
  const { session, graph } = getState();
  const action = linkAndGoOn(session.state, graph, pair, `link ${nameOf(pair.from)} into ${nameOf(pair.to)}`);
  if (action) act(action as Action);
  if (work.tour) return nextInTour(pair);
  if (live.playsNow(pair.from)) return live.take(pair.to);
  lookAt(null);
  update({ song: pair.to });
  if (!player.state().playing) load(pair.to);
}

/** A new song directly after the one that goes on. */
export function add(from: TrackId, id: TrackId) {
  act(addAfter(getState().session.state, from, id));
}

/** Go through the steps of the route without a link, and hear each one. */
export function startTour() {
  const [first] = openSteps(getState().session.state, getState().graph);
  if (!first) return;
  update({ tour: { done: 0 } });
  hear(first, first.from);
}

/** The next step without a link behind this one on the route. After the last one, the tour ends. */
export function nextInTour(pair: Pair) {
  const { session, graph } = getState();
  const route = routeIds();
  const next = openSteps(session.state, graph).find((step) => route.indexOf(step.from) > route.indexOf(pair.from));
  if (next) {
    update({ tour: { done: (work.tour?.done ?? 0) + 1 } });
    return hear(next, next.from);
  }
  closeChange();
  notify('You heard all changes of the route.');
}

export { samePair };
