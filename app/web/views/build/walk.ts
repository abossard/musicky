import { said } from '../../../core/said';
import { routeOf } from '../../../core/session';
import type { TrackId } from '../../../core/types';
import { notify } from '../../notice';
import { player } from '../../player';
import { act, getState } from '../../store';
import * as live from './live/live';
import { closeChange, focusOn, goToChange, goToSong, workNow } from './look';
import { hear } from './pairs';
import { linkAndGoOn, openSteps, type Pair } from './steps';
import { m } from '../../words';

/* The person walks along the route: from change to change, or with the live mode, which goes by itself. */

const titleOf = (id: TrackId) => getState().byId.get(id)?.title ?? said('build_a_track');
const routeIds = () => routeOf(getState().session.state.set).map((s) => s.id);

/** Link the pair and go on: into the second song, or to the next change that nobody heard. */
export function goOn(pair: Pair) {
  const { session, graph } = getState();
  const action = linkAndGoOn(session.state, graph, pair, said('build_step_link_into', { from: titleOf(pair.from), to: titleOf(pair.to) }));
  if (action) act(action);
  if (workNow().tour) return nextInTour(pair);
  if (live.playsNow(pair.from)) return live.take(pair.to);
  closeChange();
  // The deck stays with the song that sounds.
  if (player.state().playing) focusOn(pair.to);
  else goToSong(pair.to);
}

/** Go through the steps of the route without a link, and hear each one. */
export function startTour() {
  const [first] = openSteps(getState().session.state, getState().graph);
  if (!first) return;
  goToChange(first, first.from, true);
  hear(first, first.from);
}

/** The next step without a link behind this one on the route. After the last one, the tour ends. */
export function nextInTour(pair: Pair) {
  const { session, graph } = getState();
  const route = routeIds();
  const next = openSteps(session.state, graph).find((step) => route.indexOf(step.from) > route.indexOf(pair.from));
  if (next) return hear(next, next.from);
  closeChange();
  notify(m.build_all_previewed());
}

/** Play the route by itself, from the song in focus or from its start. The focus goes with the music, until the person looks at a different song. */
export function playLive() {
  const route = routeIds();
  const { song } = workNow();
  const first = getState().byId.get((song && route.includes(song) ? song : route[0]) ?? '');
  if (!first) return;
  let last = song;
  live.start(first, (pair) => {
    if (workNow().song !== last) return;
    goToChange(pair, pair.from, false);
    last = pair.from;
  });
}
