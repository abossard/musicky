import { ApiError } from '../api';
import { connection } from './output';
import { textOf } from '../words';

const KEEP = 6;
/** Decoded excerpts. The last used one is at the end. */
const clips = new Map<string, Promise<AudioBuffer>>();

/** An exact excerpt from the server, ready to play. */
export function loadClip(url: string): Promise<AudioBuffer> {
  const clip = clips.get(url) ?? fetchClip(url);
  clips.delete(url);
  clips.set(url, clip);
  if (clips.size > KEEP) clips.delete(clips.keys().next().value!);
  clip.catch(() => clips.delete(url));
  return clip;
}

async function fetchClip(url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new ApiError(response.status, textOf((await response.json()).message));
  return connection().context.decodeAudioData(await response.arrayBuffer());
}

export const channelsOf = (buffer: AudioBuffer) => Array.from({ length: buffer.numberOfChannels }, (_, c) => buffer.getChannelData(c));
