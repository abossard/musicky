import { statSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Accuracy, JobName, JobStatus, Probe, Round, TrackId } from '../core/types';
import type { Config } from './config';
import type { Events } from './events';
import { createPythonService } from './python';
import { UserError } from './userError';

/** The Python side: jobs that analyse music, and the review rounds that measure and improve the accuracy. */
export interface Analysis {
  round(): Promise<Round | null>;
  answer(probe: string, answer: string): Promise<void>;
  accuracy(): Promise<Accuracy>;
  /** Makes the fine curves of one track, also while a job runs. Ends when they are ready. */
  makeWave(id: TrackId): Promise<void>;
  job(): JobStatus;
  start(job: JobName, folders?: string[]): Promise<JobStatus>;
  stop(): Promise<JobStatus>;
  close(): Promise<void>;
}

const JOBS: JobName[] = ['analyze', 'waves', 'map', 'dropdetector', 'allin1', 'tune', 'round'];
const POLL = 500;
/** A long job shows its first results in the library after this time, and then again and again. */
const READ_AGAIN = 60_000;
/** The point where the review rounds stop. TARGET_EXACT and TARGET_COVERAGE in analysis/src/edm_analysis/rounds.py. */
const TARGET = { sureExact: 0.95, coverage: 0.7 };

interface RawPlay {
  id: string;
  start: number;
  end: number;
  mark: number | null;
  click_shift?: number;
}

interface RawProbe extends Pick<Probe, 'id' | 'track' | 'title' | 'question' | 'prompt' | 'options' | 'tap' | 'answer'> {
  theory: string;
  plays: RawPlay[];
  kind?: string;
  bar?: number;
  confidence?: number;
}

interface RawReport {
  answers: number;
  tracks: number;
  calibration: { band: string; n: number; exact: number | null }[];
  coverage: number | null;
  target: { met: boolean };
  reviewer: Accuracy['reviewer'];
  rounds: { round: number; answered: number; total: number; fresh_exact: Record<string, number | null> }[];
}

const toProbe = ({ id, track, title, prompt, question, theory, options, tap, answer, plays, kind, bar, confidence }: RawProbe): Probe => ({
  id,
  track,
  title,
  prompt,
  question,
  kind: kind ?? theory,
  bar: bar ?? null,
  confidence: confidence ?? null,
  options,
  tap,
  answer,
  plays: plays.map(({ click_shift, ...play }) => (click_shift == null ? play : { ...play, clickShift: click_shift })),
});

const toAccuracy = ({ answers, tracks, calibration, coverage, target, reviewer, rounds }: RawReport): Accuracy => ({
  answers,
  tracks,
  bands: calibration.map(({ band, n, exact }) => ({ band, answers: n, exact })),
  coverage,
  target: { ...TARGET, met: target.met },
  reviewer,
  rounds: rounds.map(({ round, answered, total, fresh_exact }) => ({ round, answered, total, exact: fresh_exact })),
});

const isFolder = (path: string) => isAbsolute(path) && statSync(path, { throwIfNoEntry: false })?.isDirectory();
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

const serve = (config: Config) => ['uv', 'run', '--no-sync', '--project', config.pythonProject, 'edm-analysis', 'serve', '--out', config.analysisDir, '--port', '0'];

/** `onChange` runs after a job changed the analysis files. */
export function createAnalysis(config: Config, events: Events, onChange: () => Promise<void>, command = serve(config)): Analysis {
  const python = createPythonService(command);
  let status: JobStatus = { job: null, running: false, progress: null, message: '', failed: false, log: [] };
  let closed = false;

  function publish(next: JobStatus): JobStatus {
    const changed = JSON.stringify(next) !== JSON.stringify(status);
    status = next;
    if (changed) events.send({ type: 'job', job: status });
    return status;
  }

  const failed = (message: string): JobStatus => ({ ...status, running: false, failed: true, message });

  async function look(job: JobName): Promise<JobStatus> {
    try {
      const now = await python.request<JobStatus>('GET', '/job');
      // A new service does not know the job: the old one died with it.
      return now.job === job ? now : failed('The analysis stopped before it was ready. Start it again.');
    } catch (error) {
      return failed((error as Error).message);
    }
  }

  /** Follow the job to its end. A job that failed or stopped also leaves results, so the library reads them each time. */
  async function follow(job: JobName) {
    let read = Date.now();
    for (;;) {
      await wait(POLL);
      const now = await look(job);
      if (closed) return;
      if (now.running) {
        publish(now);
        if (Date.now() - read < READ_AGAIN) continue;
        await onChange().catch(() => {});
        read = Date.now();
        continue;
      }
      publish({ ...now, running: true, message: 'Musicky reads the results' });
      const end = await onChange().then(() => now, (error: Error) => failed(error.message));
      if (!closed) publish(end);
      return;
    }
  }

  return {
    async round() {
      const raw = await python.request<{ round: number; probes: RawProbe[] } | null>('GET', '/round');
      return raw?.probes ? { number: raw.round, probes: raw.probes.map(toProbe) } : null;
    },
    answer: (probe, answer) => python.request('POST', `/answers/${encodeURIComponent(probe)}`, { answer }),
    accuracy: async () => toAccuracy(await python.request<RawReport>('GET', '/report')),
    makeWave: (id) => python.request('POST', '/wave', { id }),
    job: () => status,
    async start(job, folders = []) {
      if (status.running) throw new UserError('Musicky already analyzes music. Wait until it is ready, or stop it.', 409);
      if (job === 'analyze' && !folders.length) throw new UserError('Choose a folder with music first.');
      const lost = folders.find((folder) => !isFolder(folder));
      if (lost !== undefined) throw new UserError(`Musicky cannot find the folder ${lost}.`);
      publish({ job, running: true, progress: null, message: 'Musicky starts the analysis', failed: false, log: [] });
      try {
        await python.request('POST', '/job', { job, folders });
      } catch (error) {
        publish(failed((error as Error).message));
        throw error;
      }
      void follow(job);
      return status;
    },
    async stop() {
      if (status.running) await python.request('POST', '/job/stop');
      return status;
    },
    async close() {
      closed = true;
      await python.close();
    },
  };
}

const JOB_BODY = {
  type: 'object',
  required: ['job'],
  properties: { job: { enum: JOBS }, folders: { type: 'array', items: { type: 'string' } } },
};
const ANSWER_BODY = { type: 'object', required: ['answer'], properties: { answer: { type: 'string' } } };

export function registerAnalysis(server: FastifyInstance, analysis: Analysis) {
  server.get('/api/check/round', () => analysis.round());
  server.get('/api/check/accuracy', () => analysis.accuracy());
  server.post<{ Params: { probe: string }; Body: { answer: string } }>('/api/check/answers/:probe', { schema: { body: ANSWER_BODY } }, async (request, reply) => {
    await analysis.answer(request.params.probe, request.body.answer);
    return reply.code(204).send();
  });
  server.get('/api/jobs', async () => analysis.job());
  server.post<{ Body: { job: JobName; folders?: string[] } }>('/api/jobs', { schema: { body: JOB_BODY } }, ({ body }) => analysis.start(body.job, body.folders));
  server.post('/api/jobs/stop', () => analysis.stop());
}
