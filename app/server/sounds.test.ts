import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import { expect, test } from 'vitest';
import { registerSounds } from './sounds';

test.each<[string, object | null, object]>([
  ['no map', null, {}],
  ['a map of an older version', { version: 1, tracks: {}, groups: [] }, {}],
  ['a map with sounds', { version: 2, tracks: {}, sounds: { a: [1, -2] } }, { a: [1, -2] }],
])('%s', async (_, map, expected) => {
  const analysisDir = await mkdtemp(join(tmpdir(), 'musicky-sounds-'));
  if (map) await writeFile(join(analysisDir, 'map.json'), JSON.stringify(map));
  const server = Fastify();
  registerSounds(server, { analysisDir });
  const answer = await server.inject('/api/sounds');
  expect(answer.json()).toEqual(expected);
  const again = await server.inject({ url: '/api/sounds', headers: { 'if-none-match': String(answer.headers.etag) } });
  expect(again.statusCode).toBe(304);
  await server.close();
  await rm(analysisDir, { recursive: true });
});
