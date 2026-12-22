import { useEffect, useState } from 'react';
import type { TrackId } from '../core/types';
import { useStore } from './store';

const KEEP = 20;
/** The last used curve is at the end. */
const cache = new Map<string, Promise<ArrayBuffer | null>>();

function fetchCurve(url: string): Promise<ArrayBuffer | null> {
  // Without a curve, the picture has one step for each bar. So an error here is not a message for the person.
  const curve = cache.get(url) ?? fetch(url).then((answer) => (answer.status === 200 ? answer.arrayBuffer() : null)).catch(() => null);
  cache.delete(url);
  cache.set(url, curve);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  return curve;
}

/** The fine levels of the stems of one track, for `createWave`. Null while they load, or when the track has none. */
export function useCurve(id: TrackId): ArrayBuffer | null {
  const version = useStore((s) => s.library.version);
  const [loaded, setLoaded] = useState<{ id: TrackId; curve: ArrayBuffer | null } | null>(null);
  useEffect(() => {
    let wanted = true;
    void fetchCurve(`/api/tracks/${id}/wave?v=${encodeURIComponent(version)}`).then((curve) => wanted && setLoaded({ id, curve }));
    return () => void (wanted = false);
  }, [id, version]);
  return loaded?.id === id ? loaded.curve : null;
}
