import { barLength } from '../../core/bars';
import type { Track } from '../../core/types';
import { ApiError, clipUrl } from '../api';
import { createGate, latency, speakers, type Sound, type SoundEvents } from './output';
import { dropPart, endOf, positionIn, takesOver, transitionParts, type Part } from './plan';
import { stretch } from './stretch';

/** A ramp of this length at the start and the end of an excerpt removes the click. */
const EDGE = 0.005;

const KEEP = 6;
/** Decoded clips. The last used one is at the end. */
const clips = new Map<string, Promise<AudioBuffer>>();

function loadClip(url: string): Promise<AudioBuffer> {
  const clip = clips.get(url) ?? fetchClip(url);
  clips.delete(url);
  clips.set(url, clip);
  if (clips.size > KEEP) clips.delete(clips.keys().next().value!);
  clip.catch(() => clips.delete(url));
  return clip;
}

async function fetchClip(url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new ApiError(response.status, (await response.json()).message);
  return speakers().context.decodeAudioData(await response.arrayBuffer());
}

/** An exact excerpt, played as it is. */
export function playClip(url: string, start: number, events: SoundEvents): Sound {
  const { context } = speakers();
  const gate = createGate();
  let source: AudioBufferSourceNode | null = null;
  let begin = 0;
  let stopped = false;
  loadClip(url).then((buffer) => {
    if (stopped) return;
    source = new AudioBufferSourceNode(context, { buffer });
    const level = new GainNode(context);
    source.connect(level).connect(gate.input);
    source.onended = () => !stopped && events.ended();
    begin = context.currentTime;
    source.start(begin);
    level.gain.setValueAtTime(1, begin + buffer.duration - EDGE);
    level.gain.linearRampToValueAtTime(0, begin + buffer.duration);
    gate.open();
    events.playing();
  }, (error) => !stopped && events.failed(error));
  return {
    time: () => (source ? start + Math.max(0, context.currentTime - begin - latency()) : null),
    stop() {
      stopped = true;
      gate.close(() => source?.stop());
    },
  };
}

interface LoadedPart {
  part: Part;
  buffer: AudioBuffer;
}

async function loadPart(part: Part): Promise<LoadedPart> {
  const buffer = await loadClip(clipUrl(part.track.id, part.from, part.to));
  if (part.rate === 1) return { part, buffer };
  const { sampleRate, numberOfChannels } = buffer;
  const channels = Array.from({ length: numberOfChannels }, (_, c) => buffer.getChannelData(c));
  const beat = (barLength(part.track.grid) / 4) * sampleRate;
  const matched = stretch(channels, part.rate, beat, sampleRate);
  const copy = new AudioBuffer({ length: matched[0].length, numberOfChannels, sampleRate });
  matched.forEach((channel, c) => copy.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
  return { part, buffer: copy };
}

/** The drops of many tracks. A track that does not load is left out. */
export async function* dropParts(tracks: Track[]): AsyncGenerator<LoadedPart> {
  let previous: Part | null = null;
  let failures = 0;
  for (const track of tracks) {
    try {
      const loaded: LoadedPart = await loadPart(dropPart(track, previous));
      yield loaded;
      previous = loaded.part;
      failures = 0;
    } catch (error) {
      if (++failures === 3) throw error;
    }
  }
}

export async function* transition(from: Track, to: Track): AsyncGenerator<LoadedPart> {
  for (const part of transitionParts(from, to)) yield loadPart(part);
}

const curve = (shape: (x: number) => number) => Float32Array.from({ length: 65 }, (_, i) => shape((i / 64) * (Math.PI / 2)));
/** Equal power: the loudness stays the same in the middle of the change. */
const RISE = curve(Math.sin);
const FALL = curve(Math.cos);
const NO_BASS = -30;

/** Play parts on one timeline with exact starts. */
export function playMix(parts: AsyncGenerator<LoadedPart>, events: SoundEvents): Sound {
  const { context } = speakers();
  const gate = createGate();
  const sources: AudioBufferSourceNode[] = [];
  /** Clock time of the start of the timeline. */
  let origin = NaN;
  let current: Part | null = null;
  let stopped = false;

  const reached = (time: number) => new Promise((done) => setTimeout(done, Math.max(0, origin + time - context.currentTime) * 1000));

  function schedule({ part, buffer }: LoadedPart) {
    const soon = context.currentTime + 0.03;
    if (Number.isNaN(origin)) origin = soon - part.at;
    // A part that comes too late moves all that follows.
    origin = Math.max(origin, soon - part.at);
    const start = origin + part.at;
    const end = origin + endOf(part);
    const source = new AudioBufferSourceNode(context, { buffer });
    const bass = new BiquadFilterNode(context, { type: 'lowshelf', frequency: 220, gain: part.bassIn == null ? 0 : NO_BASS });
    const level = new GainNode(context, { gain: 0 });
    source.connect(bass).connect(level).connect(gate.input);
    level.gain.setValueCurveAtTime(RISE, start, Math.max(EDGE, part.fadeIn));
    level.gain.setValueCurveAtTime(FALL, end - Math.max(EDGE, part.fadeOut), Math.max(EDGE, part.fadeOut));
    const beat = barLength(part.track.grid) / 4 / part.rate;
    for (const [time, before, after] of [[part.bassIn, NO_BASS, 0], [part.bassOut, 0, NO_BASS]] as const) {
      if (time == null) continue;
      bass.gain.setValueAtTime(before, origin + time - beat);
      bass.gain.linearRampToValueAtTime(after, origin + time);
    }
    source.start(start);
    sources.push(source);
  }

  async function run() {
    let last: Part | null = null;
    for await (const loaded of parts) {
      if (stopped) return;
      schedule(loaded);
      last = loaded.part;
      if (!current) {
        gate.open();
        events.playing();
      }
      await reached(takesOver(last));
      if (stopped) return;
      current = last;
      events.follow(last.track);
    }
    if (last) await reached(endOf(last));
    if (!stopped) events.ended();
  }
  run().catch((error) => !stopped && events.failed(error));

  return {
    time: () => (current ? positionIn(current, context.currentTime - latency() - origin) : null),
    stop() {
      stopped = true;
      gate.close(() => sources.forEach((source) => source.stop()));
    },
  };
}
