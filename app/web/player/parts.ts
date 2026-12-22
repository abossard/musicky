import { barLength } from '../../core/bars';
import { clipUrl } from '../api';
import { channelsOf, loadClip } from './clips';
import { CLOSE } from './output';
import { endOf, SEAM, type Part } from './plan';
import { stretch } from './stretch';

/* A part of a mix as sound: its excerpt with the right tempo, on the timeline of the sound clock. */

/** A ramp of this length at the start and the end of an excerpt removes the click. */
export const EDGE = 0.005;

export interface LoadedPart {
  part: Part;
  buffer: AudioBuffer;
}

export async function loadPart(part: Part): Promise<LoadedPart> {
  const buffer = await loadClip(clipUrl(part.track.id, part.from, part.to));
  if (part.rate === 1) return { part, buffer };
  const { sampleRate, numberOfChannels } = buffer;
  const beat = (barLength(part.track.grid) / 4) * sampleRate;
  const matched = stretch(channelsOf(buffer), part.rate, beat, sampleRate);
  const copy = new AudioBuffer({ length: matched[0].length, numberOfChannels, sampleRate });
  matched.forEach((channel, c) => copy.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
  return { part, buffer: copy };
}

const curve = (shape: (x: number) => number) => Float32Array.from({ length: 65 }, (_, i) => shape(i / 64));
/** Equal power: the loudness stays the same in the middle of the change. */
const RISE = curve((x) => Math.sin((x * Math.PI) / 2));
const FALL = curve((x) => Math.cos((x * Math.PI) / 2));
/** Two pieces with the same music: the sum stays the same. */
const SEAM_RISE = curve((x) => x);
const SEAM_FALL = curve((x) => 1 - x);
const NO_BASS = -30;

/** Start a part at its place. `origin` is the clock time of the start of the timeline. A part cannot start before `soon`, so what is late starts in its middle. */
export function startPart({ part, buffer }: LoadedPart, origin: number, soon: number, output: AudioNode): AudioBufferSourceNode {
  const { context } = output;
  const start = Math.max(soon, origin + part.at);
  const passed = Math.max(0, start - origin - part.at);
  const end = origin + endOf(part);
  const source = new AudioBufferSourceNode(context, { buffer });
  const bass = new BiquadFilterNode(context, { type: 'lowshelf', frequency: 220, gain: part.bassIn == null ? 0 : NO_BASS });
  const level = new GainNode(context, { gain: 0 });
  source.connect(bass).connect(level).connect(output);
  level.gain.setValueCurveAtTime(part.fadeIn === SEAM ? SEAM_RISE : RISE, start, Math.max(EDGE, passed > EDGE ? CLOSE : part.fadeIn));
  level.gain.setValueCurveAtTime(part.fadeOut === SEAM ? SEAM_FALL : FALL, end - Math.max(EDGE, part.fadeOut), Math.max(EDGE, part.fadeOut));
  const beat = barLength(part.track.grid) / 4 / part.rate;
  for (const [time, before, after] of [[part.bassIn, NO_BASS, 0], [part.bassOut, 0, NO_BASS]] as const) {
    if (time == null) continue;
    bass.gain.setValueAtTime(before, origin + time - beat);
    bass.gain.linearRampToValueAtTime(after, origin + time);
  }
  source.start(start, passed);
  return source;
}
