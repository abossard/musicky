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

let output: { context: AudioContext; master: GainNode } | null = null;

/** The connection to the speakers. The browser allows it only after a click or a key. */
export function speakers() {
  if (!output) {
    const context = new AudioContext({ latencyHint: 'interactive' });
    const master = new GainNode(context, { gain: LEVEL });
    master.connect(context.destination);
    output = { context, master };
  }
  if (output.context.state !== 'running') void output.context.resume();
  return output;
}

/** The first start of the speakers is slow. So it begins with the first touch, before the click is complete. */
for (const type of ['pointerdown', 'keydown']) addEventListener(type, speakers, { once: true, capture: true });

/** Seconds from the sound in the browser to the sound in the ear. */
export const latency = () => (output ? output.context.baseLatency + (output.context.outputLatency || 0) : 0);

export interface Gate {
  input: AudioNode;
  open(): void;
  /** Close, then run `after` when there is silence. */
  close(after?: () => void): void;
}

const OPEN = 0.006;
const CLOSE = 0.03;

/** The valve between one sound and the speakers. Short ramps, so there is no click. */
export function createGate(): Gate {
  const { context, master } = speakers();
  const node = new GainNode(context, { gain: 0 });
  node.connect(master);
  const ramp = (to: number, seconds: number) => {
    const now = context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(node.gain.value, now);
    node.gain.linearRampToValueAtTime(to, now + seconds);
  };
  return {
    input: node,
    open: () => ramp(1, OPEN),
    close(after) {
      ramp(0, CLOSE);
      setTimeout(() => {
        node.disconnect();
        after?.();
      }, CLOSE * 1000 + 30);
    },
  };
}
