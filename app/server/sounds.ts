import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config';

/** The measured sound of each song, from the map of the analysis. Empty without a map and with a map of an older version. */
export function registerSounds(server: FastifyInstance, config: Pick<Config, 'analysisDir'>) {
  const file = join(config.analysisDir, 'map.json');
  let ready = { etag: '', body: '{}' };
  server.get('/api/sounds', async (request, reply) => {
    const state = await stat(file).catch(() => null);
    const etag = `"${state?.size}-${state?.mtimeMs}"`;
    if (ready.etag !== etag) {
      const map = state && JSON.parse(await readFile(file, 'utf8'));
      ready = { etag, body: JSON.stringify(map?.version === 2 ? map.sounds : {}) };
    }
    reply.headers({ 'cache-control': 'no-cache', etag });
    if (request.headers['if-none-match'] === etag) return reply.code(304).send();
    return reply.type('application/json; charset=utf-8').send(ready.body);
  });
}
