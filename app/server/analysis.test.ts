import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { said } from '../core/said';
import type { JobStatus, ServerEvent } from '../core/types';
import { createAnalysis, registerAnalysis } from './analysis';
import { readConfig } from './config';
import { sendUserErrors } from './userError';

let folder: string;
let server: FastifyInstance;
let sent: JobStatus[];
let refreshed: number;

const service = () => JSON.parse(readFileSync(join(folder, 'state.json'), 'utf8')) as { starts: number; pid: number; asked: object };
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

function start(command = [process.execPath, join(import.meta.dirname, 'analysis.fake.ts'), join(folder, 'state.json')]) {
  const events = { send: (event: ServerEvent) => void (event.type === 'job' && sent.push(event.job)) };
  const analysis = createAnalysis(readConfig({ MUSICKY_ANALYSIS_DIR: folder }), events, async () => void refreshed++, command);
  server = Fastify();
  sendUserErrors(server);
  registerAnalysis(server, analysis);
  server.addHook('onClose', () => analysis.close());
}

async function call(method: 'GET' | 'POST', url: string, payload?: object) {
  const response = await server.inject({ method, url, payload });
  return { status: response.statusCode, body: response.body ? response.json() : null };
}

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'musicky-analysis-'));
  for (const name of ['new', 'new/inside', 'out', 'empty']) mkdirSync(join(folder, name));
  for (const name of ['new/a.mp3', 'new/inside/b.mp3', 'out/c.mp3']) writeFileSync(join(folder, name), '');
  sent = [];
  refreshed = 0;
});
afterEach(async () => {
  await server.close();
  rmSync(folder, { recursive: true });
});

test('a round and the accuracy come from the service in the words of Musicky, and an answer stays', async () => {
  start();
  await call('POST', '/api/check/answers/r02-p001', { answer: 'b' });
  const { body: round } = await call('GET', '/api/check/round');
  expect(round).toMatchObject({ number: 2, probes: [{ kind: 'grid', bar: null, answer: 'b', prompt: said('server_question_accent'), options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], plays: [{ clickShift: 0 }, { clickShift: 2 }] }] });
  const { body: accuracy } = await call('GET', '/api/check/accuracy');
  expect(accuracy).toMatchObject({
    answers: 3,
    bands: [{ band: '95-100', answers: 1, exact: 0.9 }],
    target: { sureExact: 0.95, coverage: 0.7, met: false },
    rounds: [{ round: 1, answered: 3, total: 40, exact: { grid: 1, start: null, label: 0.5 } }],
  });
  expect(await call('POST', '/api/check/answers/none', { answer: 'b' })).toMatchObject({ status: 404, body: { message: 'This question does not exist.' } });
});

test.each([
  { work: { job: 'analyze', folders: [''], without: ['out'] }, asked: { job: 'analyze', folders: ['new', 'new/inside'] } },
  { work: { job: 'analyze', folders: ['new', 'empty'], without: ['new/inside'] }, asked: { job: 'analyze', folders: ['new'] } },
  { work: { job: 'repair', tracks: ['a1'] }, asked: { job: 'repair', tracks: ['a1'] } },
])('the analysis gets exactly what the person chose: $work', async ({ work, asked }) => {
  const inFolder = ({ folders, without, ...rest }: { job: string; folders?: string[]; without?: string[]; tracks?: string[] }) => {
    const paths = (names?: string[]) => names?.map((name) => join(folder, name));
    return JSON.parse(JSON.stringify({ ...rest, folders: paths(folders), without: paths(without) })) as object;
  };
  start();
  expect((await call('POST', '/api/jobs', inFolder(work))).status).toBe(200);
  expect(service().asked).toEqual(inFolder(asked));
});

test.each([
  { state: 'is there, so the copy is known', isThere: true, isChanged: false, status: 400 },
  { state: 'is gone, so the copy can take its place', isThere: false, isChanged: false, status: 200 },
  { state: 'is there, but the copy changed, so it can be a different track', isThere: true, isChanged: true, status: 200 },
])('a second copy of a track, when the first file $state', async ({ isThere, isChanged, status }) => {
  const id = 'a'.repeat(16);
  const [first, copy] = ['new/a.mp3', 'out/c.mp3'].map((name) => join(realpathSync(folder), name));
  writeFileSync(join(folder, 'index.json'), JSON.stringify({ [id]: { path: first } }));
  const { size, mtimeNs } = statSync(copy, { bigint: true });
  writeFileSync(join(folder, 'file-notes.json'), JSON.stringify({ [copy]: [Number(size), Number(mtimeNs), id.repeat(4)] }));
  if (isChanged) writeFileSync(copy, 'a new title');
  if (!isThere) rmSync(first);
  start();
  expect((await call('POST', '/api/jobs', { job: 'analyze', folders: [join(folder, 'out')] })).status).toBe(status);
});

test.each([
  { job: 'analyze', stop: false, end: { failed: false, message: 'Ready' } },
  { job: 'tune', stop: false, end: { failed: true, message: 'There are not enough answers.' } },
  { job: 'allin1', stop: true, end: { failed: false, message: 'Stopped' } },
  { job: 'map', stop: false, end: { failed: true, message: said('server_job_died') } },
])('the job $job reports each change to its end, and the library reads the results', async ({ job, stop, end }) => {
  start();
  expect(await call('POST', '/api/jobs', { job, folders: [folder] })).toMatchObject({ status: 200, body: { job, running: true } });
  expect((await call('POST', '/api/jobs', { job })).status).toBe(409);
  if (stop) await call('POST', '/api/jobs/stop');
  await vi.waitFor(() => expect(sent.at(-1)).toMatchObject({ job, running: false, ...end }), { timeout: 20_000 }); // The computer can be busy.
  expect(refreshed).toBe(1);
  expect((await call('GET', '/api/jobs')).body).toEqual(sent.at(-1));
});

test.each([
  { body: { job: 'analyze', folders: ['/no/such/folder'] }, message: said('server_folder_not_found', { name: '/no/such/folder' }) },
  { body: { job: 'analyze', folders: ['test-music'] }, message: said('server_folder_not_found', { name: 'test-music' }) },
  { body: { job: 'analyze' }, message: said('server_select_folder') },
  { body: { job: 'repair' }, message: said('server_select_track') },
])('a job does not start with $body', async ({ body, message }) => {
  start();
  const answer = await call('POST', '/api/jobs', body);
  expect(answer.status).toBe(400);
  expect(answer.body.message).toEqual(message);
  expect(sent).toEqual([]);
});

test('the service starts again after it died, and stops with Musicky', async () => {
  start();
  await call('GET', '/api/check/round');
  process.kill(service().pid, 'SIGKILL');
  expect((await call('GET', '/api/check/round')).status).toBe(200);
  expect(service().starts).toBe(2);
  const { pid } = service();
  await server.close();
  expect(isAlive(pid)).toBe(false);
});

test.each([
  { name: 'uv is missing', command: ['/no/such/program'], key: 'server_uv_missing' as const },
  { name: 'the packages are missing', command: [process.execPath, join(import.meta.dirname, 'analysis.fake.ts'), 'unused', 'broken'], key: 'server_analysis_not_set_up' as const },
])('when $name, the person learns what to do and the jobs still answer', async ({ command, key }) => {
  start(command);
  for (const [method, url, body] of [['GET', '/api/check/round'], ['GET', '/api/check/accuracy'], ['POST', '/api/jobs', { job: 'map' }]] as const) {
    const answer = await call(method, url, body);
    expect(answer.status).toBe(503);
    expect(answer.body.message).toEqual(said(key));
  }
  expect((await call('GET', '/api/jobs')).body).toMatchObject({ job: 'map', running: false, failed: true });
});
