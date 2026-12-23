import { stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { FolderChoice, Grid, Track, TrackId } from '../core/types';
import { createClips } from './clips';
import type { Config } from './config';
import type { ArtworkStore } from './artwork';
import { COVER_SIZES, type Covers } from './covers';
import { isOnlyInCloud } from './files';
import { listFolder } from './folders';
import { findNewFiles, mainFolder, newFilesIn } from './newFiles';
import type { LibraryStore } from './library';
import { readCover } from './mp3';
import { sendFile } from './sendFile';
import { said } from '../core/said';
import { UserError } from './userError';

interface OneTrack {
  Params: { id: TrackId };
}

/** The type in an MP3 tag can be anything, also a type that a browser runs. */
const PICTURES = new Set(['image/png', 'image/gif', 'image/webp', 'image/bmp']);

const PATHS = { type: 'array', items: { type: 'string' } };
const CHOICE_BODY = { type: 'object', required: ['folders', 'without'], properties: { folders: PATHS, without: PATHS } };

/** Sound and pictures: the whole track with ranges, exact excerpts, and covers. `prepareCovers` makes the pictures of the lists before the person scrolls. */
export function registerMedia(server: FastifyInstance, library: LibraryStore, config: Config, covers: Covers, artwork: ArtworkStore) {
  const clips = createClips(join(config.home, 'clips'));

  const trackOf = (id: TrackId) => library.read().tracks.find((track) => track.id === id);

  /** The path comes from the library. No part of a request becomes a path. */
  async function musicFile(id: TrackId): Promise<string> {
    const path = library.pathOf(id);
    await stat(path).catch(() => {
      throw new UserError(said('server_file_missing', { name: basename(path) }), 404);
    });
    return path;
  }

  server.get<OneTrack>('/api/tracks/:id/audio', async (request, reply) => sendFile(request, reply, await musicFile(request.params.id), 'audio/mpeg'));

  /** The beat grid for the clicks. `shift` moves the strong click by this number of beats, for a question about bar 1. */
  function clickGrid(id: TrackId, shift: number): Grid {
    const { grid } = trackOf(id)!;
    return { ...grid, firstDownbeat: grid.firstDownbeat + shift * grid.period };
  }

  server.get<OneTrack & { Querystring: { from: string; to: string; clicks?: string; shift?: string } }>('/api/tracks/:id/clip', async (request, reply) => {
    const { from, to, clicks, shift = '0' } = request.query;
    const path = await musicFile(request.params.id);
    const grid = clicks === '1' ? clickGrid(request.params.id, Number(shift)) : null;
    return sendFile(request, reply, await clips.get(path, Number(from), Number(to), grid), 'audio/wav');
  });

  const pictureIn = async (path: string) => (isOnlyInCloud(await stat(path)) ? null : readCover(path));

  /** The real artwork, or the picture in the file. The person can look at both, so the version decides. */
  async function pictureOf(track: Track, version: string | undefined) {
    if (version && version === track.artwork?.version) {
      const data = await artwork.picture(track);
      return data && { mime: 'image/jpeg', data };
    }
    return pictureIn(await musicFile(track.id));
  }

  /** A picture of the size that the page needs, else the one with its full size. An empty answer when there is none. With `v`, a version from the library, the browser keeps it for ever. */
  server.get<OneTrack & { Querystring: { size?: string; v?: string } }>('/api/tracks/:id/cover', async (request, reply) => {
    const size = Number(request.query.size);
    const track = trackOf(request.params.id);
    if (!track) throw new UserError(said('server_track_unknown'), 404);
    const wanted = request.query.v;
    const version = wanted && wanted === track.artwork?.file ? wanted : track.cover;
    if (!version) return reply.code(204).send();
    const small = COVER_SIZES.includes(size) ? await covers.get(version, size, () => pictureOf(track, version)) : null;
    const picture = small ?? (await pictureOf(track, version));
    if (!picture) return reply.code(204).send();
    reply.header('cache-control', wanted === version ? 'private, max-age=31536000, immutable' : 'private, max-age=3600');
    return reply.type(PICTURES.has(picture.mime) ? picture.mime : 'image/jpeg').send(picture.data);
  });

  server.get<{ Querystring: { path?: string } }>('/api/folders', async (request) => listFolder(config.analysisDir, request.query.path ?? (await mainFolder(config.analysisDir))));
  server.get('/api/folders/new', () => findNewFiles(config.analysisDir));
  /** A large choice needs time. When the person changes the choice before the answer, the page asks again, and the count of the old choice stops. */
  server.post<{ Body: FolderChoice }>('/api/folders/count', { schema: { body: CHOICE_BODY } }, async ({ body }, reply) => {
    const gone = new AbortController();
    reply.raw.on('close', () => gone.abort());
    const found = await newFilesIn(config.analysisDir, body, gone.signal);
    return Object.fromEntries(found.map(({ chosen, places }) => [chosen, places.reduce((sum, { files }) => sum + files, 0)]));
  });

  /** One at a time, so that the computer stays free for the person. */
  async function prepareCovers() {
    const tracks = new Map(library.read().tracks.flatMap((t) => (t.cover && !t.missing ? [[t.cover, t.id]] : [])));
    for (const [version, id] of tracks) {
      if (!server.server.listening) return;
      await covers.get(version, COVER_SIZES[0], () => pictureOf(trackOf(id)!, version)).catch(() => null);
    }
  }
  return { prepareCovers };
}
