import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const RATE = 150;
/** vocal, instruments, bass, kick, hihat, as waves.py writes them. */
export const FULL_STEMS = [255, 200, 180, 255, 90];

/** Writes a file with the curves of a track: all bars have the same levels. `kicks` is in seconds, and null when it is not measured. */
export function writeCurves(file: string, { seconds, kicks = null, levels = FULL_STEMS }: { seconds: number; kicks?: number | null; levels?: number[] }) {
  const frames = Math.ceil(seconds * RATE);
  const head = Buffer.alloc(16);
  head.write('MWV\u0001', 'latin1');
  head.writeFloatLE(RATE, 4);
  head.writeUInt32LE(frames, 8);
  head.writeInt16LE(kicks == null ? -32768 : Math.round(kicks * 10_000), 12);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.concat([head, ...levels.flatMap((level) => [Buffer.alloc(frames, level), Buffer.alloc(frames, level)])]));
}
