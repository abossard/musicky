import type { FastifyInstance } from 'fastify';
import type { Config } from './config';
import type { LibraryStore } from './library';

/** Sound and pictures: the whole track with ranges, exact excerpts, and covers. */
export function registerMedia(_server: FastifyInstance, _library: LibraryStore, _config: Config) {}
