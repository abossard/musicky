import { useEffect, useEffectEvent, useMemo, useState } from 'react';
import { apply } from '../../../core/session';
import type { SessionState, TrackId } from '../../../core/types';
import { isForView } from '../../focus';
import { playOrStop } from '../../playOrStop';
import { act, useStore } from '../../store';
import { isLive } from './live/live';
import { ALL, River, songIn, type Focus } from './river/River';
import { usePlan, type Planning } from './route/planning';
import { goToSong } from './look';
import { hear, link } from './pairs';

interface RiverViewProps {
  state: SessionState;
  /** While the person shapes the route, the river shows the route that they get. */
  planning: Planning | null;
  ways: TrackId[];
  song: TrackId | null;
}

/** The river with the work on the set: links, moves, the route, and the keys for the chosen songs. */
export function RiverView({ state, planning, ways, song }: RiverViewProps) {
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const pair = useStore((s) => s.change);
  const session = useStore((s) => s.session.id);
  const [choice, setChoice] = useState({ ids: NONE, song, session });
  // The list, the ways and the deck move the focus too. Then only this song is chosen.
  const chosen = choice.session === session && (choice.song === song || (song && choice.ids.has(song))) ? choice.ids : NONE;
  const setChosen = (ids: ReadonlySet<TrackId>) => setChoice({ ids, song, session });
  const plan = usePlan(planning ?? NO_PLANNING);
  const set = useMemo(() => (planning && plan.route ? apply(state, { type: 'route', ids: plan.route }).set : state.set), [state, planning, plan.route]);
  // The river has one focus for a song and for a way out of it.
  const focus = useMemo((): Focus => (pair && pair.from === song ? { is: 'way', ...pair } : song ? { is: 'song', song } : ALL), [song, pair]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (!isForView(event)) return;
    const ids = chosen.size ? [...chosen] : song ? [song] : [];
    if (!ids.length) return;
    if (event.key === 'Escape' && chosen.size) return setChosen(NONE);
    if (event.key === 'Delete' || event.key === 'Backspace') act({ type: 'remove', ids });
    else if (event.key === 'a') act({ type: 'aside', ids, aside: ids.some((id) => state.set.some((s) => s.id === id && !s.aside)) });
    else return;
    event.preventDefault();
    setChosen(NONE);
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
      onFocus={(next) => (next.is === 'way' ? hear({ from: next.from, to: next.to }, next.from) : goToSong(songIn(next)))}
      onOpen={(id) => !isLive() && playOrStop(byId.get(id)!)}
      onLink={(from, to) => link({ from, to })}
      onMove={(ids, landing, aside) => act({ type: 'move', ids, ...landing, aside: aside || undefined })}
      onChoose={(ids) => setChosen(new Set(ids))}
    />
  );
}

const NONE: ReadonlySet<TrackId> = new Set();
const EMPTY_PLAN = { wish: { minutes: 0, energy: [] }, route: null };
const NO_PLANNING: Planning = { now: () => EMPTY_PLAN, subscribe: () => () => undefined, shape() {}, another() {} };
