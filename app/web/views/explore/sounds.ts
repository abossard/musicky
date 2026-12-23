import { useCallback, useEffect, useState } from 'react';
import type { Sounds } from '../../../core/similar';
import { api } from '../../api';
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

/** `sounds` is null until they are there. It asks only while `wanted`. */
export function useSounds(wanted: boolean): { sounds: Sounds | null; failed: boolean; loadAgain(): void } {
  const version = useStore((s) => s.library.version);
  const [{ sounds, failed }, setState] = useState<{ sounds: Sounds | null; failed: boolean }>({ sounds: null, failed: false });
  const loadAgain = useCallback(() => {
    loadSounds().then((sounds) => setState({ sounds, failed: false }), () => setState({ sounds: null, failed: true }));
  }, []);
  useEffect(() => {
    if (wanted) loadAgain();
  }, [wanted, version, loadAgain]);
  return { sounds, failed, loadAgain };
}
