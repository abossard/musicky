import { useEffect, useState } from 'react';
import type { TrackId } from '../core/types';
import { useStore } from './store';

const KEEP = 20;
/** The last used curve is at the end. */
const cache = new Map<string, Promise<ArrayBuffer | null>>();

function fetchCurve(url: string): Promise<ArrayBuffer | null> {
  // Without a curve, the picture has one step for each bar. So an error here is not a message for the person.
  const curve = cache.get(url) ?? fetch(url).then((answer) => (answer.ok ? answer.arrayBuffer() : null)).catch(() => null);
  cache.delete(url);
  cache.set(url, curve);
  if (cache.size > KEEP) cache.delete(cache.keys().next().value!);
  void curve.then((bytes) => bytes || cache.delete(url));
  return curve;
}

/** The fine levels of the stems of one track, for the pictures in `wave`. Null until they are here. When the track has none, the server makes them, and they come some seconds later. */
export function useCurve(id: TrackId): ArrayBuffer | null {
  const version = useStore((s) => s.library.version);
  const [loaded, setLoaded] = useState<{ id: TrackId; curve: ArrayBuffer } | null>(null);
  useEffect(() => {
    let wanted = true;
    const get = () => void fetchCurve(`/api/tracks/${id}/wave?v=${version}`).then((curve) => wanted && curve && setLoaded({ id, curve }));
    const onReady = (event: Event) => (event as CustomEvent<TrackId>).detail === id && get();
    get();
    addEventListener('musicky:wave', onReady);
    return () => {
      wanted = false;
      removeEventListener('musicky:wave', onReady);
    };
  }, [id, version]);
  return loaded?.id === id ? loaded.curve : null;
}
