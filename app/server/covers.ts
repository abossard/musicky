import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { buffer } from 'node:stream/consumers';
import { createFileCache } from './fileCache';
import type { Picture } from './id3';

/** The widths of the small pictures, in pixels. */
export const COVER_SIZES = [96, 192, 384];

/** Small square pictures of the covers, in a folder with a size limit. */
export interface Covers {
  /** `version` names the picture, so tracks with the same picture share one file. Null when `read` gives no picture, or a damaged one. */
  get(version: string, size: number, read: () => Promise<Picture | null>): Promise<Picture | null>;
}

const LIMIT = 128 * 1024 * 1024;

async function shrink(picture: Picture | null, size: number): Promise<Buffer> {
  if (!picture) throw new Error('There is no picture.');
  const square = `scale=${size}:${size}:force_original_aspect_ratio=increase:flags=area,crop=${size}:${size}`;
  const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-i', '-', '-frames:v', '1', '-vf', square, '-pix_fmt', 'yuvj420p', '-q:v', '3', '-f', 'mjpeg', '-'], { stdio: ['pipe', 'pipe', 'ignore'] });
  ffmpeg.stdin.on('error', () => {}); // The exit code tells what went wrong.
  ffmpeg.stdin.end(picture.data);
  const [small] = await Promise.all([buffer(ffmpeg.stdout), once(ffmpeg, 'close')]);
  if (ffmpeg.exitCode !== 0 || !small.length) throw new Error('This picture is damaged.');
  return small;
}

export function createCovers(folder: string): Covers {
  const files = createFileCache(folder, LIMIT);
  return {
    async get(version, size, read) {
      const file = await files.get(`${version}-${size}.jpg`, async () => shrink(await read(), size)).catch(() => null);
      return file == null ? null : { mime: 'image/jpeg', data: await readFile(file) };
    },
  };
}
