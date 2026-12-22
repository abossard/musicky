import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { buildServer } from './server';

const FOLDER = join(import.meta.dirname, '../../.work/tests/server', String(process.pid));
let server: FastifyInstance;

beforeAll(async () => {
  const [home, analysisDir, virtualDjDir] = ['home', 'analysis', 'VirtualDJ'].map((name) => join(FOLDER, name));
  server = await buildServer({ port: 0, production: true, home, analysisDir, virtualDjDir, pythonProject: FOLDER });
});
afterAll(async () => {
  await server.close();
  await rm(FOLDER, { recursive: true, force: true });
});

test.each([
  ['a page of Musicky', { host: 'localhost:3000', origin: 'http://localhost:3000' }, 200],
  ['a program on this computer', { host: '127.0.0.1:3000' }, 200],
  ['a different web site', { host: 'localhost:3000', origin: 'https://example.com' }, 403],
  ['a different program on this computer', { host: 'localhost:3000', origin: 'http://localhost:8080' }, 403],
  ['a page without an address', { host: 'localhost:3000', origin: 'null' }, 403],
  ['a web site with a name that points to this computer', { host: 'example.com:3000', origin: 'http://example.com:3000' }, 403],
])('a request from %s', async (_, headers, status) => {
  const answer = await server.inject({ method: 'POST', url: '/api/sessions', headers, payload: { name: 'Test' } });
  expect(answer.statusCode).toBe(status);
});
