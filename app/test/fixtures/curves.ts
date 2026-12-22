import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Song } from './songs';
import { barsOf, barSeconds, duration } from './synth';

const RATE = 150;
/** The order in the file, as waves.py writes it. */
const STEMS = ['vocal', 'instruments', 'bass', 'kick', 'hihat'] as const;

interface Sound {
  seconds: number;
  /** How many seconds the kicks are later than the beats. Null when it is not measured. */
  kicks?: number | null;
  /** How loud a stem is at this second, 0 to 1. */
  level: (stem: (typeof STEMS)[number], at: number) => number;
}

/** A file with the curves of a track. */
export function curveFile({ seconds, kicks = null, level }: Sound): Buffer {
  const frames = Math.ceil(seconds * RATE);
  const head = Buffer.alloc(16);
  head.write('MWV\u0001', 'latin1');
  head.writeFloatLE(RATE, 4);
  head.writeUInt32LE(frames, 8);
  head.writeInt16LE(kicks == null ? -32768 : Math.round(kicks * 10_000), 12);
  const curve = (stem: (typeof STEMS)[number], share: number) => Buffer.from(Uint8Array.from({ length: frames }, (_, i) => Math.round(255 * Math.min(1, level(stem, i / RATE)) * share)));
  return Buffer.concat([head, ...STEMS.flatMap((stem) => [curve(stem, 1), curve(stem, 0.6)])]);
}

/** The same level from the start to the end. */
export function writeCurves(file: string, sound: Omit<Sound, 'level'>) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, curveFile({ ...sound, level: () => 0.8 }));
}

/** How a sound of the test songs gets quiet after its start. The seconds until it is nearly silent, and where in a beat it starts. */
const HITS = { kick: { fall: 0.12, start: 0 }, bass: { fall: 0.18, start: 0.5 }, hihat: { fall: 0.04, start: 0.5 } };

/** The curves of a test song. Its beats are exact, so the kicks are on them. */
export function songCurves(song: Song): Buffer {
  const bars = barsOf(song);
  const beat = barSeconds(song) / 4;
  return curveFile({
    seconds: duration(song),
    kicks: 0,
    level(stem, at) {
      const beats = (at - song.firstDownbeat) / beat;
      const loud = bars[Math.floor(beats / 4)]?.levels[stem] ?? 0;
      if (stem === 'vocal' || stem === 'instruments') return loud * (0.75 + 0.25 * Math.sin(at * 9));
      const { fall, start } = HITS[stem];
      return loud * Math.exp((-((beats - start + 1) % 1) * beat) / fall);
    },
  });
}
