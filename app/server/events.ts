import type { FastifyInstance } from 'fastify';
import type { ServerEvent } from '../core/types';

/** Tells every open browser window about a change. */
export interface Events {
  send(event: ServerEvent): void;
}

/** `present` gives what a window must know when it connects, because it can miss events while it has no connection. */
export function registerEvents(server: FastifyInstance, present: () => ServerEvent[]): Events {
  const clients = new Set<(event: ServerEvent) => void>();
  server.get('/api/events', (request, reply) => {
    reply.hijack();
    reply.raw.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    reply.raw.write(': ready\n\n');
    const write = (event: ServerEvent) => reply.raw.write(`data: ${JSON.stringify(event)}\n\n`);
    const beat = setInterval(() => reply.raw.write(': beat\n\n'), 20_000);
    present().forEach(write);
    clients.add(write);
    request.raw.on('close', () => {
      clearInterval(beat);
      clients.delete(write);
    });
  });
  server.addHook('preClose', async () => server.server.closeAllConnections());
  return { send: (event) => clients.forEach((write) => write(event)) };
}
