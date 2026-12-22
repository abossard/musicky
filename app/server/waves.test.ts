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
import { UserError } from './userError';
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
  good: async () => cp(await realCurve(), waveFile(folder, 'good'), { recursive: true }),
  damaged: () => Promise.reject(new UserError('Musicky cannot draw this waveform.', 422)),
};

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'musicky-waves-'));
  [sent, wave] = [[], ''];
  const tracks = () => [{ id: 'gone', missing: true }, { id: 'good', wave }] as Library['tracks'];
  const library = { read: () => ({ tracks: tracks() }), pathOf: (id) => `/m/${id}.mp3`, refresh: async () => void (wave = 'v2') } as Partial<LibraryStore> as LibraryStore;
  server = Fastify();
  registerWaves(server, library, { makeWave: (id) => answers[id]() }, { send: (event) => sent.push(event) }, { ...readConfig({}), analysisDir: folder });
});
afterEach(async () => {
  await server.close();
  rmSync(folder, { recursive: true });
});

const ask = (id: TrackId, v = wave) => server.inject(`/api/tracks/${id}/wave?v=${v}`);

test.skipIf(noRealMusic())('the first question starts the work, a message says that it is ready, and the browser keeps the answer', async () => {
  const early = await ask('good');
  expect([early.statusCode, early.json().message, early.headers['cache-control']]).toEqual([404, 'Musicky makes the waveform of this track now. It is ready in some seconds.', 'no-store']);
  await expect.poll(() => sent).toEqual([{ type: 'wave', id: 'good' }]);
  const ready = await ask('good');
  expect([ready.statusCode, ready.rawPayload.length, ready.headers['cache-control']]).toEqual([200, statSync(await realCurve()).size, 'private, max-age=31536000, immutable']);
  expect((await ask('good', 'v1')).headers['cache-control']).toBe('no-cache');
});

test.each([
  ['damaged', 'Musicky cannot draw this waveform.'],
  ['gone', 'The file "gone.mp3" is not at its known place.'],
])('a %s file has no waveform, and the answer says why', async (id, message) => {
  await ask(id);
  await expect.poll(async () => (await ask(id)).json().message).toBe(message);
  expect(sent).toEqual([]);
});
