import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { cp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test } from 'vitest';
import type { Library, ServerEvent, TrackId } from '../core/types';
import { noRealMusic, realCurve } from '../test/fixtures/real-library';
import { readConfig } from './config';
import type { LibraryStore } from './library';
import { said } from '../core/said';
import { sendUserErrors, UserError } from './userError';
import { next, registerWaves, waveFile, type Making, type MakingEvent } from './waves';

const want = (id: TrackId): MakingEvent => ({ type: 'want', id });
const end = (id: TrackId, reason?: string): MakingEvent => ({ type: 'end', id, reason });

test.each<[string, MakingEvent[], Partial<Making>]>([
  ['the first wish starts at once', [want('a')], { now: 'a', waiting: [] }],
  ['the last wish is the next one', [want('a'), want('b'), want('c')], { now: 'a', waiting: ['c', 'b'] }],
  ['a second wish for a track brings it to the front', [want('a'), want('b'), want('c'), want('b'), want('a')], { now: 'a', waiting: ['b', 'c'] }],
  ['the oldest wishes go away', [...'abcdefgh'].map(want), { now: 'a', waiting: ['h', 'g', 'f', 'e', 'd'] }],
  ['the end of one starts the next', [want('a'), want('b'), end('a')], { now: 'b', waiting: [] }],
  ['a late end of a different track changes nothing', [want('a'), end('b')], { now: 'a' }],
  ['a damaged file does not come again', [want('a'), end('a', 'It is damaged.'), want('a')], { now: null, failed: { a: 'It is damaged.' } }],
  ['after a different error, a wish starts it again', [want('a'), end('a'), want('a')], { now: 'a', failed: {} }],
])('%s', (_, events, wanted) => {
  expect(events.reduce(next, { now: null, waiting: [], failed: {} })).toMatchObject(wanted);
});

let folder: string;
let server: FastifyInstance;
let sent: ServerEvent[];
let wave: string;
const answers: Record<TrackId, () => Promise<void>> = {
  slow: () => new Promise(() => {}),
  good: async () => cp(await realCurve(), waveFile(folder, 'good'), { recursive: true }),
  damaged: () => Promise.reject(new UserError(said('server_waveform_failed'), 422)),
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'musicky-waves-'));
  [sent, wave] = [[], ''];
  const tracks = () => [{ id: 'gone', missing: true }, { id: 'good', wave }] as Library['tracks'];
  const library = { read: () => ({ tracks: tracks() }), pathOf: (id) => `/m/${id}.mp3`, refresh: async () => void (wave = 'v2') } as Partial<LibraryStore> as LibraryStore;
  server = Fastify();
  sendUserErrors(server);
  registerWaves(server, library, { makeWave: (id) => answers[id]() }, { send: (event) => sent.push(event) }, { ...readConfig({}), analysisDir: folder });
});
afterEach(async () => {
  await server.close();
  rmSync(folder, { recursive: true });
});

const ask = (id: TrackId, v = wave) => server.inject(`/api/tracks/${id}/wave?v=${v}`);
const make = (id: TrackId) => server.inject({ method: 'POST', url: `/api/tracks/${id}/wave` });

test.skipIf(noRealMusic())('only a wish starts the work, a message says that it is ready, and the browser keeps the answer', async () => {
  for (let i = 0; i < 2; i++) {
    const early = await ask('good');
    expect([early.statusCode, early.json().message, early.headers['cache-control']]).toEqual([404, said('server_no_waveform'), 'no-store']);
  }
  expect(sent).toEqual([]);
  expect((await make('good')).statusCode).toBe(202);
  await expect.poll(() => sent).toEqual([{ type: 'wave', id: 'good' }]);
  const ready = await ask('good');
  expect([ready.statusCode, ready.rawPayload.length, ready.headers['cache-control']]).toEqual([200, statSync(await realCurve()).size, 'private, max-age=31536000, immutable']);
  expect((await ask('good', 'v1')).headers['cache-control']).toBe('no-cache');
});

test('a damaged file has no waveform, and the message says why, also the second time', async () => {
  await make('damaged');
  await expect.poll(() => sent).toEqual([{ type: 'wave', id: 'damaged', problem: said('server_waveform_failed') }]);
  expect((await make('damaged')).json().message).toEqual(said('server_waveform_failed'));
});

test('a wish that leaves the line tells the browser, so the person can ask again', async () => {
  for (const id of ['slow', 'a', 'b', 'c', 'd', 'e', 'f']) await make(id);
  expect(sent).toEqual([{ type: 'wave', id: 'a' }]);
});

test('a file that is gone has no waveform', async () => {
  expect((await make('gone')).json().message).toEqual(said('server_file_missing', { name: 'gone.mp3' }));
});
