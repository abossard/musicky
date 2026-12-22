import { useEffect, useState } from 'react';
import type { TrackDetail, TrackId } from '../core/types';
import { api } from './api';
import { attempt, getState, useStore } from './store';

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

/** The detail of one track, or null while it loads. */
export function useTrackDetail(id: TrackId | null): TrackDetail | null {
  const version = useStore((s) => s.library.version);
  const [loaded, setLoaded] = useState<TrackDetail | null>(null);
  useEffect(() => {
    if (!id) return;
    let wanted = true;
    void attempt(() => fetchDetail(id)).then((detail) => wanted && detail && setLoaded(detail));
    return () => void (wanted = false);
  }, [id, version]);
  if (!id) return null;
  return loaded?.id === id ? loaded : (cache.get(id)?.detail ?? null);
}
