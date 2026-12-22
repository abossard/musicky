import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Grid } from '../core/types';
import { UserError } from './userError';

/** Exact excerpts of a track as WAV files, in a folder with a size limit. */
export interface Clips {
  /** The file with the excerpt. With a grid, there is a click on each beat, and a stronger click on bar 1. */
  get(track: string, from: number, to: number, clicks: Grid | null): Promise<string>;
}

const RATE = 44100;
const CHANNELS = 2;
const LONGEST = 60;
const WAV_HEADER = 44;
/** The first frames after a jump in an MP3 file are not correct. So the decoder starts earlier. */
const RUN_UP = 1;
const run = promisify(execFile);

async function decode(track: string, from: number, seconds: number): Promise<Buffer> {
  const runUp = Math.min(from, RUN_UP);
  const input = ['-ss', String(from - runUp), '-i', track];
  const output = ['-ss', String(runUp), '-t', String(seconds), '-map', '0:a:0', '-ac', String(CHANNELS), '-ar', String(RATE), '-f', 's16le', '-'];
  try {
    const { stdout } = await run('ffmpeg', ['-v', 'error', '-nostdin', ...input, ...output], { encoding: 'buffer', maxBuffer: (LONGEST + 1) * RATE * CHANNELS * 2 });
    return stdout;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new UserError('Musicky needs ffmpeg to play excerpts. Install it with "brew install ffmpeg".', 500);
    throw new UserError('This music file cannot be decoded. The file is possibly damaged.', 500);
  }
}

/** A short tone that fades out, higher and louder on bar 1. */
function click(accent: boolean): Float32Array {
  const [pitch, volume] = accent ? [1760, 0.9] : [1100, 0.45];
  return Float32Array.from({ length: 0.03 * RATE }, (_, i) => volume * Math.exp(-i / (0.006 * RATE)) * Math.sin((2 * Math.PI * pitch * i) / RATE));
}

/** The sound with a click on each beat. `from` is the time of the first sample in the track. */
export function withClicks(sound: Buffer, grid: Grid, from: number): Buffer {
  const frames = sound.length / 2 / CHANNELS;
  const clicks = new Float32Array(frames);
  const [accent, plain] = [click(true), click(false)];
  const start = (beat: number) => Math.round((grid.firstDownbeat + beat * grid.period - from) * RATE);
  for (let beat = Math.ceil((from - grid.firstDownbeat) / grid.period); start(beat) < frames; beat++) {
    clicks.set((beat % 4 === 0 ? accent : plain).subarray(0, frames - start(beat)), start(beat));
  }
  const mixed = Buffer.allocUnsafe(sound.length);
  for (let i = 0; i < sound.length / 2; i++) {
    const value = sound.readInt16LE(i * 2) * 0.7 + clicks[Math.floor(i / CHANNELS)] * 32767;
    mixed.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(value))), i * 2);
  }
  return mixed;
}

function wavHeader(bytes: number): Buffer {
  const header = Buffer.alloc(WAV_HEADER);
  header.write('RIFF', 0);
  header.writeUInt32LE(WAV_HEADER - 8 + bytes, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(CHANNELS, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * CHANNELS * 2, 28);
  header.writeUInt16LE(CHANNELS * 2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(bytes, 40);
  return header;
}

/** Deletes the files that nobody used for the longest time, until the folder is small enough. */
async function limitFolder(folder: string, limit: number) {
  const names = (await readdir(folder)).filter((name) => name.endsWith('.wav'));
  const files = await Promise.all(names.map(async (name) => ({ path: join(folder, name), ...(await stat(join(folder, name))) })));
  let total = files.reduce((sum, f) => sum + f.size, 0);
  for (const file of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
    if (total <= limit) return;
    await rm(file.path, { force: true });
    total -= file.size;
  }
}

export function createClips(folder: string, limit = 256 * 1024 * 1024): Clips {
  const running = new Map<string, Promise<string>>();

  async function make(file: string, track: string, from: number, to: number, clicks: Grid | null) {
    const sound = await decode(track, from, to - from);
    if (!sound.length) throw new UserError('This excerpt starts after the end of the track.');
    const content = clicks ? withClicks(sound, clicks, from) : sound;
    await mkdir(folder, { recursive: true });
    await writeFile(`${file}.part`, Buffer.concat([wavHeader(content.length), content]));
    await rename(`${file}.part`, file);
    await limitFolder(folder, limit);
    return file;
  }

  return {
    async get(track, from, to, clicks) {
      if (!(from >= 0 && to > from && to - from <= LONGEST)) throw new UserError(`An excerpt starts in the track and has a length of ${LONGEST} seconds or less.`);
      const { mtimeMs, size } = await stat(track);
      const beat = clicks && [clicks.firstDownbeat, clicks.period];
      const name = createHash('sha1').update(JSON.stringify([track, mtimeMs, size, from, to, beat])).digest('hex');
      const file = join(folder, `${name}.wav`);
      const now = new Date();
      if (await utimes(file, now, now).then(() => true, () => false)) return file;
      if (!running.has(file)) running.set(file, make(file, track, from, to, clicks).finally(() => running.delete(file)));
      return running.get(file)!;
    },
  };
}
