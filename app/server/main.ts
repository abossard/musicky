import { join } from 'node:path';
import { buildServer } from './server';
import { readConfig } from './config';

const config = readConfig();
const server = await buildServer(config);

if (config.production) {
  await server.register(await import('@fastify/static'), { root: join(import.meta.dirname, '../../dist') });
} else {
  await server.register(await import('@fastify/middie'));
  const { createServer } = await import('vite');
  const vite = await createServer({ cacheDir: join(config.home, 'vite'), server: { middlewareMode: true, hmr: { server: server.server } } });
  server.use((req, res, next) => (req.url?.startsWith('/api/') ? next() : vite.middlewares(req, res, next)));
  server.addHook('preClose', () => vite.close()); // Its open sockets keep the server alive.
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void server.close().then(() => process.exit(0)));
await server.listen({ port: config.port, host: '127.0.0.1' }).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'EADDRINUSE') throw error;
  console.error(`The port ${config.port} is in use. Perhaps Musicky runs already: http://localhost:${config.port}`);
  process.exit(1);
});
console.log(`Musicky is ready: http://localhost:${config.port}`);
