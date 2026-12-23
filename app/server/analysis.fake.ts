/** Stands in for `edm-analysis serve` in the tests. Node runs it directly. Arguments: a file for its state, and a mode. */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [stateFile, mode] = process.argv.slice(2);
if (mode === 'broken') process.exit(1);

const starts = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')).starts + 1 : 1;
const remember = (asked: object) => writeFileSync(stateFile, JSON.stringify({ starts, pid: process.pid, asked }));
remember({});

const probe = {
  id: 'r02-p001', track: 'a1', title: 'Artist - Song', theory: 'grid', question: 'ab', prompt: 'Which one has the accent on bar 1?',
  plays: [{ id: 'a', start: 1, end: 9, mark: 1, click_shift: 0 }, { id: 'b', start: 1, end: 9, mark: 1, click_shift: 2 }],
  options: [{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }], tap: false, answer: null as string | null,
};
const report = {
  answers: 3, tracks: 2, coverage: 0.283, reviewer: { repeats: 2, same: 0.5 }, target: { sure_exact: 0.9, sure_n: 1, coverage: 0.283, met: false },
  calibration: [{ band: '95-100', n: 1, exact: 0.9 }],
  rounds: [{ round: 1, answered: 3, total: 40, fresh: 40, fresh_exact: { grid: 1, start: null, label: 0.5 } }],
};
let job = { job: null as string | null, running: false, progress: null as number | null, message: '', failed: false, log: [] as string[] };

function run(name: string) {
  job = { job: name, running: true, progress: 0, message: 'Track 1 of 2', failed: false, log: ['Track 1'] };
  if (name === 'allin1') return;
  setTimeout(() => {
    if (name === 'map') process.exit(1);
    const failed = name === 'tune';
    job = { ...job, running: false, progress: 1, failed, message: failed ? 'There are not enough answers.' : 'Ready' };
  }, 700);
}

const routes: Partial<Record<string, (body: { answer: string; job: string }) => unknown>> = {
  'GET /round': () => ({ round: 2, theories: [], probes: [probe], progress: { answered: 0, total: 1 } }),
  'GET /report': () => report,
  'GET /job': () => job,
  'POST /job': (body) => (remember(body), run(body.job), job),
  'POST /job/stop': () => (job = { ...job, running: false, message: 'Stopped' }),
  'POST /wave': () => null,
  'POST /answers/r02-p001': (body) => void (probe.answer = body.answer),
};

const server = createServer(async (request, response) => {
  let text = '';
  for await (const chunk of request) text += chunk;
  const route = routes[`${request.method} ${request.url}`];
  response.statusCode = route ? 200 : 404;
  response.end(JSON.stringify(route ? (route(JSON.parse(text || '{}')) ?? null) : { message: 'This question does not exist.' }));
});
console.log('warning: a library can print a line first');
server.listen(0, '127.0.0.1', () => console.log(JSON.stringify({ port: (server.address() as { port: number }).port })));
process.stdin.on('end', () => process.exit(0)).resume();
