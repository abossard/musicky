import { useDeferredValue, useMemo } from 'react';
import { waysOn } from '../../../../core/graph';
import { inScope } from '../../../../core/session';
import type { Track, TrackId } from '../../../../core/types';
import { useStore } from '../../../store';
import { tracksOf } from '../order';
import { useWork } from '../look';

/** The songs that can come after this one. The set reacts at once to each key, and this list follows a moment later. */
export function useWays(after: Track | undefined, route: TrackId[], inSet: ReadonlySet<TrackId>) {
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const graph = useStore((s) => s.graph);
  const scope = useStore((s) => s.session.state.scope);
  const energy = useWork((w) => w.energy);
  const from = useDeferredValue(after);
  const library = useMemo(() => tracks.filter((t) => inScope(t, { scope })), [tracks, scope]);
  return useMemo(
    () => (from ? waysOn(from, { graph, set: tracksOf([...inSet], byId), crate: new Set([...inSet].filter((id) => !route.includes(id))), library, played: tracksOf(route.slice(0, route.indexOf(from.id) + 1), byId), energy }) : []),
    [from, graph, inSet, byId, library, route, energy],
  );
}
