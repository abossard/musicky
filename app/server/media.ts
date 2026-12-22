import { access } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Grid, TrackId } from '../core/types';
import { createClips } from './clips';
import type { Config } from './config';
import { listFolder } from './folders';
import type { LibraryStore } from './library';
import { readCover } from './mp3';
import { sendFile } from './sendFile';
import { UserError } from './userError';

interface OneTrack {
  Params: { id: TrackId };
}

/** The type in an MP3 tag can be anything, also a type that a browser runs. */
const PICTURES = new Set(['image/png', 'image/gif', 'image/webp', 'image/bmp']);

/** Sound and pictures: the whole track with ranges, exact excerpts, and covers. */
export function registerMedia(server: FastifyInstance, library: LibraryStore, config: Config) {
  const clips = createClips(join(config.home, 'clips'));

  /** The path comes from the library. No part of a request becomes a path. */
  async function musicFile(id: TrackId): Promise<string> {
    const path = library.pathOf(id);
    await access(path).catch(() => {
      throw new UserError(`The file "${basename(path)}" is not at its known place.`, 404);
    });
    return path;
  }

  server.get<OneTrack>('/api/tracks/:id/audio', async (request, reply) => sendFile(request, reply, await musicFile(request.params.id), 'audio/mpeg'));

  /** The beat grid for the clicks. `shift` moves the strong click by this number of beats, for a question about bar 1. */
  function clickGrid(id: TrackId, shift: number): Grid {
    const { grid } = library.read().tracks.find((track) => track.id === id)!;
    return { ...grid, firstDownbeat: grid.firstDownbeat + shift * grid.period };
  }

  server.get<OneTrack & { Querystring: { from: string; to: string; clicks?: string; shift?: string } }>('/api/tracks/:id/clip', async (request, reply) => {
    const { from, to, clicks, shift = '0' } = request.query;
    const path = await musicFile(request.params.id);
    const grid = clicks === '1' ? clickGrid(request.params.id, Number(shift)) : null;
    return sendFile(request, reply, await clips.get(path, Number(from), Number(to), grid), 'audio/wav');
  });

  server.get<OneTrack>('/api/tracks/:id/cover', async (request, reply) => {
    const cover = await readCover(await musicFile(request.params.id));
    reply.header('cache-control', 'private, max-age=3600');
    if (!cover) throw new UserError('This track has no picture.', 404);
    return reply.type(PICTURES.has(cover.mime) ? cover.mime : 'image/jpeg').send(cover.data);
  });

  server.get<{ Querystring: { path?: string } }>('/api/folders', (request) => listFolder(request.query.path));
}
