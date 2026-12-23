import { newLink, type Link } from '../../../core/graph';
import { said } from '../../../core/said';
import { routeOf } from '../../../core/session';
import type { OneAction, TrackId } from '../../../core/types';
import { notify } from '../../notice';
import { player } from '../../player';
import { act, getState } from '../../store';
import * as live from './live/live';
import { goToChange } from './look';
import { addAfter, goThere, samePair, type Pair } from './steps';
import { m } from '../../words';

/* What the person does with two songs: hear how one goes into the other, link them, or send the route there. */

const trackOf = (id: TrackId | null | undefined) => getState().byId.get(id ?? '');
const linkOf = ({ from, to }: Pair) => getState().graph.link(from, to);
const routeLength = () => routeOf(getState().session.state.set).length;

/** Put the pair in focus and play how one song goes into the other one. In the live mode, the song that plays goes there at the next phrase. */
export function hear(pair: Pair, song?: TrackId | null) {
  if (live.playsNow(pair.from)) return live.take(pair.to);
  goToChange(pair, song);
  if (!live.isLive()) play(pair);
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

const nameOf = (id: TrackId) => trackOf(id)?.title ?? said('build_a_track');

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
  act(isNew ? { type: 'together', name: said('build_step_link_into', { from: nameOf(pair.from), to: nameOf(pair.to) }), actions: [addAfter(state, pair.from, pair.to, true), made] } : made);
  if (!samePair(getState().change, pair)) goToChange(pair, pair.from);
}

/** The route goes from one song of the pair directly into the other one. */
export function route(pair: Pair) {
  const before = routeLength();
  const action = goThere(getState().session.state, pair);
  if (!action) return;
  act(action);
  const gone = before - routeLength();
  notify(gone > 0 ? m.build_set_updated_crate({ count: gone }) : m.build_set_updated());
}

/** A new song directly after the one that goes on. */
export function add(from: TrackId, id: TrackId) {
  act(addAfter(getState().session.state, from, id));
}
