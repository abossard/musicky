import type { FastifyInstance } from 'fastify';
import type { Said } from '../core/said';

/** An error that the person can understand. The browser gets `said` and makes the sentence. `message` is for the log. */
export class UserError extends Error {
  constructor(readonly said: Said | string, readonly statusCode = 400) {
    super(typeof said === 'string' ? said : `${said.say} ${JSON.stringify(said.values ?? {})}`);
  }
}

/** What the person reads about an error. An error of a program is plain text. */
export const saidOf = (error: unknown): Said | string => (error instanceof UserError ? error.said : (error as Error).message);

export function sendUserErrors(server: FastifyInstance) {
  server.setErrorHandler((error, _request, reply) => (error instanceof UserError ? reply.code(error.statusCode).send({ message: error.said }) : reply.send(error)));
}
