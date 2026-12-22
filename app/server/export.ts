import type { FastifyInstance } from 'fastify';
import type { ExportPlan, ExportRun } from '../core/types';
import type { Config } from './config';
import type { Database } from './database';
import type { LibraryStore } from './library';
import type { Sessions } from './sessions';

/** Writes the set of a session to the MP3 files and to VirtualDJ, and can take each write back. */
export interface Exporter {
  plan(session: number): Promise<ExportPlan>;
  run(session: number): Promise<ExportRun>;
  runs(session: number): ExportRun[];
  undo(run: number): Promise<ExportRun>;
}

export function createExporter(_db: Database, _config: Config, _library: LibraryStore, _sessions: Sessions): Exporter {
  throw new Error('not built yet');
}

export function registerExport(_server: FastifyInstance, _exporter: Exporter) {}
