import { useEffect, useState } from 'react';
import type { Sounds } from '../../../core/similar';
import { api } from '../../api';
import { attempt } from '../../notice';
import { getState, useStore } from '../../store';

/* The measured sound of each song. The browser asks for it only when the person needs it, and keeps it for one version of the library. */

let kept: { version: string; sounds: Promise<Sounds> } | null = null;

export function loadSounds(): Promise<Sounds> {
  const { version } = getState().library;
  if (kept?.version !== version) {
    const sounds = api.sounds();
    kept = { version, sounds };
    void sounds.catch(() => (kept = null));
  }
  return kept.sounds;
}

/** Null until the sounds are there. It asks only while `wanted`. */
export function useSounds(wanted: boolean): Sounds | null {
  const version = useStore((s) => s.library.version);
  const [sounds, setSounds] = useState<Sounds | null>(null);
  useEffect(() => {
    if (wanted) void attempt(async () => setSounds(await loadSounds()));
  }, [wanted, version]);
  return sounds;
}
