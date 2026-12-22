import type { Track } from '../../core/types';

/** One thing that makes a sound: a file, a clip, or a mix. */
export interface Sound {
  /** The second of the file that the person hears now. Null until there is a sound. */
  time(): number | null;
  stop(): void;
}

/** What a sound tells the player. */
export interface SoundEvents {
  playing(): void;
  waiting(): void;
  /** In a mix, the person now follows this track. */
  follow(track: Track): void;
  ended(): void;
  failed(error: unknown): void;
}

/** Two loud tracks at the same time must not distort. */
const LEVEL = 0.75;

const VOLUME_KEY = 'musicky.volume';
let loudness = Number(localStorage.getItem(VOLUME_KEY) ?? 1);

/** How loud Musicky plays, 0 to 1. This browser keeps it. The square makes equal steps sound equal. */
export const volume = {
  get: () => loudness,
  set(value: number) {
    loudness = value;
    localStorage.setItem(VOLUME_KEY, String(value));
    output?.master.gain.setTargetAtTime(LEVEL * value ** 2, output.context.currentTime, 0.015);
  },
};

interface Output {
  context: AudioContext;
  master: GainNode;
}

let output: Output | null = null;

/** The connection to the sound hardware. It is silent until the first click or key of the person. */
export function connection(): Output {
  if (!output) {
    const context = new AudioContext({ latencyHint: 'interactive' });
    const master = new GainNode(context, { gain: LEVEL * volume.get() ** 2 });
    master.connect(context.destination);
    output = { context, master };
  }
  return output;
}

/** The connection, ready to play. The browser allows it only after a click or a key. */
export function speakers(): Output {
  const now = connection();
  if (now.context.state !== 'running') void now.context.resume();
  return now;
}

/**
 * The first contact with the sound hardware can take a second, and `new AudioContext` stops the page for this time.
 * The question for the devices makes the same contact in the background. After it, the connection is quick.
 */
void navigator.mediaDevices?.enumerateDevices().then(connection, connection);
for (const type of ['pointerdown', 'keydown']) addEventListener(type, speakers, { once: true, capture: true });

/** Seconds from the sound in the browser to the sound in the ear. */
export const latency = () => (output ? output.context.baseLatency + (output.context.outputLatency || 0) : 0);

export interface Gate {
  input: AudioNode;
  open(): void;
  /** Close now or at a time of the clock, then run `after` when there is silence. */
  close(after?: () => void, at?: number): void;
}

const OPEN = 0.006;
export const CLOSE = 0.03;

/** The valve between one sound and the speakers. Short ramps, so there is no click. */
export function createGate(): Gate {
  const { context, master } = speakers();
  const node = new GainNode(context, { gain: 0 });
  node.connect(master);
  const ramp = (to: number, seconds: number, at = context.currentTime) => {
    // Without sound hardware, the clock of Safari is not a number.
    if (!Number.isFinite(at)) return;
    node.gain.cancelScheduledValues(at);
    node.gain.setValueAtTime(node.gain.value, at);
    node.gain.linearRampToValueAtTime(to, at + seconds);
  };
  return {
    input: node,
    open: () => ramp(1, OPEN),
    close(after, at = context.currentTime) {
      ramp(0, CLOSE, at);
      setTimeout(() => {
        node.disconnect();
        after?.();
      }, (at - context.currentTime + CLOSE) * 1000 + 30);
    },
  };
}
