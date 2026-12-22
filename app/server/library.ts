import type { FastifyInstance } from 'fastify';
import type { Library, TrackDetail, TrackId } from '../core/types';
import type { Config } from './config';
import type { Database } from './database';
import type { Events } from './events';

/** All that Musicky knows about the tracks. The database is a copy: the analysis files, the MP3 tags and VirtualDJ are the sources. */
export interface LibraryStore {
  read(): Library;
  track(id: TrackId): TrackDetail;
  pathOf(id: TrackId): string;
  /** Import what changed in the sources since the last time, then tell the browsers. */
  refresh(): Promise<void>;
}

export function createLibrary(_db: Database, _config: Config, _events: Events): LibraryStore {
  throw new Error('not built yet');
}

export function registerLibrary(_server: FastifyInstance, _library: LibraryStore) {}
