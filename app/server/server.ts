import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAnalysis, registerAnalysis } from './analysis';
import { registerArtists } from './artists';
import { createArtwork } from './artwork';
import type { Config } from './config';
import { createCovers } from './covers';
import { openDatabase } from './database';
import { registerEvents } from './events';
import { createExporter, registerExport } from './export';
import { createLibrary, registerLibrary } from './library';
import { registerMedia } from './media';
import { createOnline } from './online';
import { createSessions, registerSessions } from './sessions';
import { UserError } from './userError';
import { registerWaves } from './waves';

/** Only pages from this machine can use the API. This stops other web sites from writing to the music files. */
function guardLocal(server: FastifyInstance) {
  server.addHook('onRequest', async (request) => {
    const host = (request.headers.host ?? '').replace(/:\d+$/, '');
    if (!['localhost', '127.0.0.1', '[::1]'].includes(host)) throw new UserError('Musicky answers only on this computer.', 403);
    const { origin } = request.headers;
    if (origin && origin !== `http://${request.headers.host}`) throw new UserError('This request came from a different web site.', 403);
  });
}

export async function buildServer(config: Config): Promise<FastifyInstance> {
  mkdirSync(config.home, { recursive: true });
  const server = Fastify({ bodyLimit: 8 * 1024 * 1024 });
  guardLocal(server);
  const db = openDatabase(join(config.home, 'musicky.db'));
  const events = registerEvents(server, () => [
    { type: 'library', version: library.read().version },
    { type: 'person', version: sessions.person().version, patch: null },
    { type: 'job', job: analysis.job() },
    artists.state(),
  ]);
  const online = createOnline(db, config);
  const artwork = createArtwork(online);
  const library = createLibrary(db, config, events, undefined, artwork.apply);
  const sessions = createSessions(db);
  const analysis = createAnalysis(config, events, () => library.refresh().then(() => artists.search()));
  const exporter = createExporter(db, config, library, sessions);
  // Musicky answers at once. Only the library waits for the first import.
  const imported = library.refresh();
  imported.catch((error) => console.error('The library cannot be read.', error));
  registerLibrary(server, library, imported);
  const covers = createCovers(join(config.home, 'covers'));
  const media = registerMedia(server, library, config, covers, artwork);
  const artists = registerArtists(server, library, online, artwork, covers, events);
  registerSessions(server, sessions, events);
  registerAnalysis(server, analysis);
  registerWaves(server, library, analysis, events, config);
  registerExport(server, exporter);
  server.addHook('onClose', async () => {
    online.close();
    await analysis.close();
    db.close();
  });
  server.addHook('onListen', async () => {
    void imported.then(artists.search, () => {});
    void imported.then(media.prepareCovers, () => {});
    // Without the Python part there is no list, and Collect says nothing about old analyses.
    void imported.then(analysis.findOld).catch(() => {});
  });
  return server;
}
