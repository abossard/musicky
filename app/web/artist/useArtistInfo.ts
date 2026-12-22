import { useEffect, useState } from 'react';
import type { ArtistInfo } from '../../core/types';
import { api } from '../api';
import { useStore } from '../store';

/** What the internet says about the artist. Without an answer, the page shows what the library knows, so an error needs no message. */
export type Info = { is: 'asking' } | { is: 'known'; info: ArtistInfo } | { is: 'nothing' };

const known = new Map<string, ArtistInfo>();

export function useArtistInfo(name: string): Info {
  const allowed = useStore((s) => s.online.allowed);
  const [answer, setAnswer] = useState<{ name: string; info: ArtistInfo | null } | null>(null);
  useEffect(() => {
    if (!allowed || known.has(name)) return;
    let wanted = true;
    setAnswer(null);
    api.artist(name).then(
      (info) => {
        if (info.complete) known.set(name, info);
        if (wanted) setAnswer({ name, info });
      },
      () => wanted && setAnswer({ name, info: null }),
    );
    return () => void (wanted = false);
  }, [name, allowed]);
  const info = known.get(name) ?? (answer?.name === name ? answer.info : undefined);
  if (info) return { is: 'known', info };
  return { is: allowed && info === undefined ? 'asking' : 'nothing' };
}
