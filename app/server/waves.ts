import { open, readdir, readFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Grid, Lane, TrackId } from '../core/types';
import type { Analysis } from './analysis';
import type { Config } from './config';
import type { Events } from './events';
import type { LibraryStore } from './library';
import { sendFile } from './sendFile';
import { loudnessOfBars } from './wholeTrack';
import { UserError } from './userError';

/** The fine curves of the stems. The analysis makes them, and waves.py describes the file. */

const HEAD = 16;
const MARK = 'MWV\u0001';
const NOT_MEASURED = -32768;
const STEMS = ['vocal', 'instruments', 'bass', 'kick', 'hihat'] as const satisfies Lane[];

const ENDING = '.bin';
const waveFolder = (analysisDir: string) => join(analysisDir, 'waves');
export const waveFile = (analysisDir: string, id: TrackId) => join(waveFolder(analysisDir), id + ENDING);

export async function tracksWithWave(analysisDir: string): Promise<Set<TrackId>> {
  const names = await readdir(waveFolder(analysisDir)).catch(() => []);
  return new Set(names.filter((name) => name.endsWith(ENDING)).map((name) => basename(name, ENDING)));
}

/** Null when there are no curves, or when they have a different version. */
async function readHead(file: string) {
  const handle = await open(file).catch(() => null);
  if (!handle) return null;
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD), 0, HEAD, 0);
    if (bytesRead < HEAD || buffer.toString('latin1', 0, 4) !== MARK) return null;
    const kicks = buffer.readInt16LE(12);
    return { rate: buffer.readFloatLE(4), frames: buffer.readUInt32LE(8), kicks: kicks === NOT_MEASURED ? null : kicks / 10_000 };
  } finally {
    await handle.close();
  }
}

/** How many seconds the kicks are later than the beats of the analysis, measured in the sound. Null: not measured. */
export const kicksAfterBeats = async (file: string) => (await readHead(file))?.kicks ?? null;

/** The loudness of each stem in each bar in dB, against the loudest stem. Null without curves. */
export async function stemsOfBars(file: string, grid: Grid, bars: number): Promise<Partial<Record<Lane, number[]>> | null> {
  const head = await readHead(file);
  if (!head) return null;
  const bytes = await readFile(file);
  return Object.fromEntries(STEMS.map((stem, i) => {
    const rms = bytes.subarray(HEAD + (i * 2 + 1) * head.frames, HEAD + (i * 2 + 2) * head.frames);
    return [stem, loudnessOfBars({ rate: head.rate, values: rms }, grid, bars)];
  }));
}

/** The track that the analysis works on now, the ones that wait, and why a track cannot have curves. */
export interface Making {
  now: TrackId | null;
  waiting: TrackId[];
  failed: Record<TrackId, string>;
}
export type MakingEvent = { type: 'want'; id: TrackId } | { type: 'end'; id: TrackId; reason?: string };

/** The person looks at the last track that he asked for, so it is the next one. The oldest wishes are from tracks that he left. */
const LONGEST_LINE = 5;

/** Pure. A wish for a track that is in work, or that failed, changes nothing. */
export function next(making: Making, event: MakingEvent): Making {
  const { now, waiting, failed } = making;
  switch (event.type) {
    case 'want':
      if (event.id === now || failed[event.id]) return making;
      if (!now) return { ...making, now: event.id };
      return { ...making, waiting: [event.id, ...waiting.filter((id) => id !== event.id)].slice(0, LONGEST_LINE) };
    case 'end':
      if (event.id !== now) return making;
      return { now: waiting[0] ?? null, waiting: waiting.slice(1), failed: event.reason ? { ...failed, [event.id]: event.reason } : failed };
  }
}

const DAMAGED = 422;

/** A track without curves gets them when a window asks for them. */
export function registerWaves(server: FastifyInstance, library: LibraryStore, analysis: Pick<Analysis, 'makeWave'>, events: Events, config: Config) {
  let making: Making = { now: null, waiting: [], failed: {} };

  function dispatch(event: MakingEvent) {
    const { now } = making;
    making = next(making, event);
    if (making.now && (making.now !== now || event.type === 'end')) void make(making.now);
  }

  async function make(id: TrackId) {
    try {
      await analysis.makeWave(id);
      // The curves also say how exact the beats are, so the library reads the track again.
      await library.refresh();
      events.send({ type: 'wave', id });
      dispatch({ type: 'end', id });
    } catch (error) {
      // Only a damaged file stays damaged. For all other errors, the next look at the track tries again.
      const isLasting = error instanceof UserError && error.statusCode === DAMAGED;
      dispatch({ type: 'end', id, reason: isLasting ? error.message : undefined });
    }
  }

  /** `v` is the version of the library. With it, the browser keeps the answer for ever. */
  server.get<{ Params: { id: TrackId }; Querystring: { v?: string } }>('/api/tracks/:id/wave', async (request, reply) => {
    const { id } = request.params;
    const path = library.pathOf(id);
    const file = waveFile(config.analysisDir, id);
    if (!(await readHead(file))) {
      reply.header('cache-control', 'no-store');
      if (library.read().tracks.find((track) => track.id === id)?.missing) throw new UserError(`The file "${basename(path)}" is not at its known place.`, 404);
      dispatch({ type: 'want', id });
      throw new UserError(making.failed[id] ?? 'Musicky makes the waveform of this track now. It is ready in some seconds.', 404);
    }
    return sendFile(request, reply, file, 'application/octet-stream', request.query.v === library.read().version);
  });
}
