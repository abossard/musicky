import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAnalysis, registerAnalysis } from './analysis';
import type { Config } from './config';
import { openDatabase } from './database';
import { registerEvents } from './events';
import { createExporter, registerExport } from './export';
import { createLibrary, registerLibrary } from './library';
import { registerMedia } from './media';
import { createSessions, registerSessions } from './sessions';

/** An error that the person can understand. The message goes to the browser. */
export class UserError extends Error {
  constructor(message: string, readonly statusCode = 400) {
    super(message);
  }
}

/** Only pages from this machine can use the API. This stops other web sites from writing to the music files. */
function guardLocal(server: FastifyInstance) {
  server.addHook('onRequest', async (request) => {
    const host = (request.headers.host ?? '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new UserError('Musicky answers only on this computer.', 403);
    const { origin } = request.headers;
    if (origin && new URL(origin).host !== request.headers.host) throw new UserError('This request came from a different web site.', 403);
  });
}

export async function buildServer(config: Config): Promise<FastifyInstance> {
  mkdirSync(config.home, { recursive: true });
  const server = Fastify({ bodyLimit: 8 * 1024 * 1024 });
  guardLocal(server);
  const db = openDatabase(join(config.home, 'musicky.db'));
  const events = registerEvents(server);
  const library = createLibrary(db, config, events);
  const sessions = createSessions(db);
  const analysis = createAnalysis(config, events, () => library.refresh());
  const exporter = createExporter(db, config, library, sessions);
  registerLibrary(server, library);
  registerMedia(server, library, config);
  registerSessions(server, sessions);
  registerAnalysis(server, analysis);
  registerExport(server, exporter);
  server.addHook('onClose', async () => {
    await analysis.close();
    db.close();
  });
  await library.refresh();
  return server;
}
