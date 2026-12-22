import type { FastifyInstance } from 'fastify';
import type { Accuracy, JobName, JobStatus, Round } from '../core/types';
import type { Config } from './config';
import type { Events } from './events';

/** The Python side: jobs that analyse music, and the review rounds that measure and improve the accuracy. */
export interface Analysis {
  round(): Promise<Round | null>;
  answer(probe: string, answer: string): Promise<void>;
  accuracy(): Promise<Accuracy>;
  job(): JobStatus;
  start(job: JobName, folders?: string[]): Promise<JobStatus>;
  stop(): Promise<JobStatus>;
  close(): Promise<void>;
}

/** `onChange` runs after a job changed the analysis files. */
export function createAnalysis(_config: Config, _events: Events, _onChange: () => Promise<void>): Analysis {
  throw new Error('not built yet');
}

export function registerAnalysis(_server: FastifyInstance, _analysis: Analysis) {}
