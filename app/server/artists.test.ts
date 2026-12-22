import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test, vi } from 'vitest';
import type { ArtistInfo, Library, Track } from '../core/types';
import { prepareLibrary, type TestLibrary } from '../test/fixtures/make-library';
import { startServices, type TestServices } from '../test/fixtures/services';
import { readConfig } from './config';
import { buildServer } from './server';

const FOLDER = join(import.meta.dirname, '../../.work/tests/artists', String(process.pid));
let files: TestLibrary;
let services: TestServices;
let server: FastifyInstance;

const start = () => buildServer(readConfig({ ...files.env, ...services.env }));
const get = async <T>(url: string) => (await server.inject(url)).json<T>();
const trackOf = async (title: string) => (await get<Library>('/api/library')).tracks.find((t) => t.title.startsWith(title))!;
const juno = () => get<ArtistInfo>('/api/artists/juno%20hale');
const allow = (allowed: boolean) => server.inject({ method: 'POST', url: '/api/online', payload: { allowed } });
const cover = async (track: Track, version = track.cover) => (await server.inject(`/api/tracks/${track.id}/cover?size=96&v=${version}`)).statusCode;

beforeAll(async () => {
  files = await prepareLibrary(FOLDER);
  services = await startServices();
  server = await start();
}, 120_000);
afterAll(async () => {
  await server.close();
  await services.close();
  await rm(FOLDER, { recursive: true, force: true });
});

test('Musicky asks nobody before the person says yes', async () => {
  const track = await trackOf('Glasshouse');
  expect(track.cover).toBeUndefined();
  expect(await juno()).toEqual({ picture: null, text: null, complete: false });
  expect((await server.inject('/api/artists/Nobody')).statusCode).toBe(404);
  await allow(false);
  expect(await juno()).toMatchObject({ complete: false });
  expect(services.asked).toEqual([]);
});

test('after a yes, there are pictures and texts, and the requests hold only names of music', async () => {
  await allow(true);
  expect(await juno()).toMatchObject({ picture: { source: 'Deezer' }, text: { about: 'Invented DJ and producer', since: { year: 1990, born: true }, source: 'Wikipedia' }, complete: true });
  const { picture } = await juno();
  expect((await server.inject(`/api/artists/Juno%20Hale/picture?size=192&v=${picture!.version}`)).headers).toMatchObject({ 'content-type': 'image/jpeg', 'cache-control': expect.stringContaining('immutable') });
  // Only the songs without their own picture get the real artwork.
  await vi.waitFor(async () => expect(await trackOf('Glasshouse')).toMatchObject({ cover: expect.any(String), artwork: { source: 'Deezer', same: 'song' } }), { timeout: 20_000, interval: 100 });
  const track = await trackOf('Glasshouse');
  expect(await cover(track)).toBe(200);
  expect(track.artwork!.file).toBeUndefined();
  expect((await trackOf('Hold The Line')).artwork).toBeUndefined();
  expect(services.asked.every(({ agent }) => agent === 'Musicky/1.0')).toBe(true);
  expect(services.asked.some(({ path }) => path.includes(files.music))).toBe(false);
});

test('an answer stays after a restart, without a new question and without the network', async () => {
  await vi.waitFor(() => expect(services.asked.some(({ path }) => path.includes('Ålesund'))).toBe(true), { timeout: 20_000 });
  await server.close();
  const before = services.asked.length;
  await services.close();
  server = await start();
  expect((await trackOf('Glasshouse')).artwork).toBeDefined();
  expect(await juno()).toMatchObject({ text: { source: 'Wikipedia' }, complete: true });
  expect(services.asked).toHaveLength(before);
  // A new question has no answer now. That is not an error.
  expect(await get<ArtistInfo>('/api/artists/Mara%20Linden')).toEqual({ picture: null, text: null, complete: false });
});
