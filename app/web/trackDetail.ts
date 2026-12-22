import { useEffect, useMemo, useState } from 'react';
import { withGrid } from '../core/edits';
import type { Track, TrackDetail, TrackId } from '../core/types';
import { api } from './api';
import { attempt } from './notice';
import { getState, sourceOf, useStore } from './store';

const KEEP = 50;

interface Entry {
  version: string;
  /** Null until the first answer arrives. After a library change, the old detail stays until the new one is here. */
  detail: TrackDetail | null;
  ready: Promise<TrackDetail>;
}

/** The last used entry is at the end. */
const cache = new Map<TrackId, Entry>();

function fetchDetail(id: TrackId): Promise<TrackDetail> {
  const { version } = getState().library;
  const known = cache.get(id);
  cache.delete(id);
  if (known?.version === version) {
    cache.set(id, known);
    return known.ready;
  }
  const entry: Entry = { version, detail: known?.detail ?? null, ready: api.track(id) };
  cache.set(id, entry);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  entry.ready.then(
    (detail) => void (entry.detail = detail),
    () => cache.get(id) === entry && cache.delete(id),
  );
  return entry.ready;
}

/** Get the detail before the person needs it, for example on hover. */
export const prefetch = (id: TrackId) => void fetchDetail(id).catch(() => undefined);

/** The detail of one track, in the bars of its beat grid, or null while it loads. The grid is the one of the library or the one of the person. */
export function useTrackDetail(track: Track): TrackDetail | null {
  const { id } = track;
  const version = useStore((s) => s.library.version);
  const [loaded, setLoaded] = useState<TrackDetail | null>(null);
  useEffect(() => {
    let wanted = true;
    void attempt(() => fetchDetail(id)).then((detail) => wanted && detail && setLoaded(detail));
    return () => void (wanted = false);
  }, [id, version]);
  const detail = loaded?.id === id ? loaded : (cache.get(id)?.detail ?? null);
  return useMemo(() => detail && withGrid(detail, sourceOf(id)?.grid ?? track.grid, track), [detail, id, track]);
}
