import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * The browser has only 6 connections to Musicky for all its windows, and an audio element keeps one until its answer ends.
 * So an answer has at most this many bytes. The browser asks for the next part when it needs it.
 */
const LONGEST_PART = 2 * 1024 * 1024;

/** The part of a file that answers a Range header. Undefined means the whole file, null means that there is no such part. */
export function readRange(header: string | undefined, size: number): { start: number; end: number } | null | undefined {
  const [, first, last] = /^bytes=(\d*)-(\d*)$/.exec(header?.trim() ?? '') ?? [];
  if (!first && !last) return undefined;
  const start = first ? Number(first) : Math.max(0, size - Number(last));
  const end = Math.min(first && last ? Number(last) : size - 1, size - 1, start + LONGEST_PART - 1);
  if (first && last && Number(last) < start) return undefined;
  return start < size ? { start, end } : null;
}

/** Send a file so that a player can jump in it. The stream closes when the browser goes away. `isForever`: the address of the file changes with its content, so the browser keeps it. */
export async function sendFile(request: FastifyRequest, reply: FastifyReply, path: string, type: string, isForever = false) {
  const { size, mtimeMs } = await stat(path);
  const etag = `"${size}-${mtimeMs}"`;
  reply.headers({ 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': isForever ? 'private, max-age=31536000, immutable' : 'no-cache', etag });
  const changed = request.headers['if-range'] != null && request.headers['if-range'] !== etag;
  const range = readRange(changed ? undefined : request.headers.range, size);
  if (range === null) return reply.code(416).header('content-range', `bytes */${size}`).send();
  const { start, end } = range ?? { start: 0, end: size - 1 };
  reply.header('content-length', end - start + 1);
  if (range) reply.code(206).header('content-range', `bytes ${start}-${end}/${size}`);
  const noBody = request.method === 'HEAD' || size === 0;
  return reply.send(noBody ? Readable.from([]) : createReadStream(path, { start, end }));
}
