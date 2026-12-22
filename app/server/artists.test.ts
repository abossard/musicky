import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { indexArtists } from '../core/artists';
import { logosIn } from '../core/logos';
import type { ArtistInfo, Library, Track } from '../core/types';
import { noRealMusic, prepareLibrary, type TestLibrary } from '../test/fixtures/real-library';
import { startServices, type TestServices } from '../test/fixtures/services';
import { readConfig } from './config';
import { buildServer } from './server';

const FOLDER = join(import.meta.dirname, '../../.work/tests/artists', String(process.pid));

describe.skipIf(noRealMusic())('with real music', () => {
  let files: TestLibrary;
  let services: TestServices;
  let server: FastifyInstance;
  /** A song with only the logo of a shop as its picture, its artist, and a song with its own picture. */
  let withLogo: Track;
  let artist: string;
  let withPicture: Track;

  const start = () => buildServer(readConfig({ ...files.env, ...services.env }));
  const get = async <T>(url: string) => (await server.inject(url)).json<T>();
  const now = async ({ id }: Track) => (await get<Library>('/api/library')).tracks.find((t) => t.id === id)!;
  const info = (name: string) => get<ArtistInfo>(`/api/artists/${encodeURIComponent(name)}`);
  const allow = (allowed: boolean) => server.inject({ method: 'POST', url: '/api/online', payload: { allowed } });

  beforeAll(async () => {
    files = await prepareLibrary(FOLDER);
    services = await startServices();
    server = await start();
    const { tracks } = await get<Library>('/api/library');
    const logos = logosIn(tracks);
    const { creditsOf } = indexArtists(tracks);
    withLogo = tracks.find((t) => logos.has(t.cover!) && t.release?.isrc)!;
    withPicture = tracks.find((t) => !logos.has(t.cover!))!;
    artist = creditsOf(withLogo)[0].name;
    services.know([{ artists: creditsOf(withLogo).map((credit) => credit.name), title: withLogo.title, isrc: withLogo.release!.isrc }]);
  }, 120_000);
  afterAll(async () => {
    await server.close();
    await services.close();
    await rm(FOLDER, { recursive: true, force: true });
  });

  test('Musicky asks nobody before the person says yes', async () => {
    expect((await now(withLogo)).artwork).toBeUndefined();
    expect(await info(artist)).toEqual({ picture: null, text: null, complete: false });
    expect((await server.inject('/api/artists/Nobody')).statusCode).toBe(404);
    await allow(false);
    expect(await info(artist)).toMatchObject({ complete: false });
    expect(services.asked).toEqual([]);
  });

  test('after a yes, there are pictures and texts, and the requests hold only names of music', async () => {
    await allow(true);
    expect(await info(artist.toLowerCase())).toMatchObject({ picture: { source: 'Deezer' }, text: { about: 'DJ and producer', since: { year: 1990, born: true }, source: 'Wikipedia' }, complete: true });
    const { picture } = await info(artist);
    expect((await server.inject(`/api/artists/${encodeURIComponent(artist)}/picture?size=192&v=${picture!.version}`)).headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': expect.stringContaining('immutable') });
    // Only a song without its own picture gets the real artwork. The picture in its file stays known.
    await vi.waitFor(async () => expect(await now(withLogo)).toMatchObject({ artwork: { source: 'Deezer', same: 'recording', file: withLogo.cover } }), { timeout: 30_000, interval: 200 });
    const { cover } = await now(withLogo);
    expect(cover).not.toBe(withLogo.cover);
    expect((await server.inject(`/api/tracks/${withLogo.id}/cover?size=96&v=${cover}`)).statusCode).toBe(200);
    expect(await now(withPicture)).toMatchObject({ cover: withPicture.cover });
    expect(services.asked.every(({ agent }) => agent === 'Musicky/1.0')).toBe(true);
    expect(services.asked.some(({ path }) => path.includes(files.music))).toBe(false);
  });

  test('an answer stays after a restart, without a new question and without the network', async () => {
    await server.close();
    await services.close();
    const before = services.asked.length;
    server = await start();
    expect((await now(withLogo)).artwork).toBeDefined();
    expect(await info(artist)).toMatchObject({ text: { source: 'Wikipedia' }, complete: true });
    expect(services.asked).toHaveLength(before);
    // A new question has no answer now. That is not an error.
    const other = indexArtists([withPicture]).creditsOf(withPicture)[0].name;
    expect(await info(other)).toEqual({ picture: null, text: null, complete: false });
  });
});
