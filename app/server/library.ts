import { createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { gunzipSync, gzip } from 'node:zlib';
import type { FastifyInstance } from 'fastify';
import { composedWord, withOneSpelling } from '../core/tags';
import type { Library, Track, TrackDetail, TrackId } from '../core/types';
import { composeLibrary, type Surroundings } from './composeLibrary';
import type { Config } from './config';
import type { Database } from './database';
import type { Events } from './events';
import { createFileWords } from './fileWords';
import { createForeignTags } from './foreignTags';
import { createLibrarySources, type TrackFile } from './librarySources';
import type { StoredDetail, TrackRow } from './trackImport';
import { said } from '../core/said';
import { UserError } from './userError';

/** All that Musicky knows about the tracks. The database is a copy: the analysis files, the MP3 tags and VirtualDJ are the sources. */
export interface LibraryStore {
  read(): Library;
  track(id: TrackId): TrackDetail;
  pathOf(id: TrackId): string;
  /** Import what changed in the sources since the last time, then tell the browsers. */
  refresh(): Promise<void>;
}

const BATCH = 40;
const LOOK_EVERY = 2000;
const EMPTY: Library = {
  tracks: [],
  coverage: { tracks: 0, missing: 0, candidates: {}, withKey: 0, withEnergy: 0, inVirtualDj: 0, withAnswers: 0, withWave: 0 },
  secondsForTrack: null,
  version: '',
};

const compress = promisify(gzip);

/** Runs `work` one at a time. A call during a run gets one more run, because its change can be too late for this run. */
function oneAtATime(work: () => Promise<void>): () => Promise<void> {
  let current = Promise.resolve();
  let next: Promise<void> | null = null;
  return () => {
    next ??= current.catch(() => {}).then(() => {
      next = null;
      return (current = work());
    });
    return next;
  };
}

/** `complete` adds what other modules know about the tracks: a better picture than the one in the file, and the corrections from other programs. */
export function createLibrary(db: Database, config: Config, events: Events, sources = createLibrarySources(config), complete = (tracks: Track[]) => tracks): LibraryStore {
  const allRows = db.prepare<[], { id: TrackId; path: string; row: string; stamp: string }>('SELECT id, path, row, stamp FROM tracks');
  const oneRow = db.prepare<[TrackId], { path: string; analysis: Buffer }>('SELECT path, analysis FROM tracks WHERE id = ?');
  const putRow = db.prepare('INSERT OR REPLACE INTO tracks (id, path, row, analysis, stamp) VALUES (?, ?, ?, ?, ?)');
  const dropRow = db.prepare('DELETE FROM tracks WHERE id = ?');
  const getValue = db.prepare<[string], { value: string }>('SELECT value FROM library WHERE key = ?');
  const putValue = db.prepare('INSERT OR REPLACE INTO library (key, value) VALUES (?, ?)');
  const foreignTags = createForeignTags(db);
  const fileWords = createFileWords(db);
  const rowsById = () => new Map(allRows.all().map((r) => [r.id, r]));

  let library = EMPTY;
  let songs: Surroundings['songs'] = new Map();
  let seen = '';

  async function importFile(file: TrackFile) {
    const loaded = await sources.load(file);
    if (loaded) loaded.row.tags = fileWords.tagsIn(file.id, loaded.row.tags).map(composedWord);
    return loaded && { tag: loaded.detail.hiddenTag, tags: loaded.row.tags, values: [file.id, file.path, JSON.stringify(loaded.row), await compress(JSON.stringify(loaded.detail)), file.stamp] };
  }

  /** Copies the changed files into the database. A track that cannot be read keeps its last good row. */
  async function importFiles(files: TrackFile[], known: ReturnType<typeof rowsById>) {
    const changed = files.filter((f) => f.stamp !== known.get(f.id)?.stamp || f.path !== known.get(f.id)?.path);
    const inIndex = new Set(files.map((f) => f.id));
    for (let i = 0; i < changed.length; i += BATCH) {
      const batch = changed.slice(i, i + BATCH);
      const rows = await Promise.all(batch.map(importFile));
      db.transaction(() => rows.forEach((row) => row && putRow.run(row.values)))();
      // A tag that names a different track of this library belongs to that track, also when the sound is the same.
      const news = foreignTags.learn(rows.flatMap((row, at) => (row?.tag && (row.tag.id === batch[at].id || !inIndex.has(row.tag.id)) ? [{ track: batch[at].id, tag: row.tag }] : [])));
      const tagsBefore = (id: TrackId) => (known.has(id) ? (JSON.parse(known.get(id)!.row) as TrackRow).tags.map(composedWord) : []);
      const words = fileWords.learn(rows.flatMap((row, at) => (row ? [{ track: batch[at].id, tags: row.tags, before: tagsBefore(batch[at].id) }] : [])));
      for (const one of [news, words]) if (one) events.send({ type: 'person', ...one });
    }
    db.transaction(() => [...known.keys()].forEach((id) => inIndex.has(id) || dropRow.run(id)))();
  }

  async function importChanges() {
    seen = await sources.state();
    const known = rowsById();
    const files = await sources.files(known);
    await importFiles(files, known);
    const around = await sources.surroundings(files, JSON.parse(getValue.get('folders')?.value ?? '{}'));
    putValue.run('folders', JSON.stringify(around.folders));
    const rows = rowsById();
    const tracks = files.filter((f) => rows.has(f.id)).map((f) => ({ ...f, row: JSON.parse(rows.get(f.id)!.row) as TrackRow }));
    const composed = composeLibrary(tracks, around);
    const next = { ...composed, tracks: complete(withOneSpelling(composed.tracks, fileWords.ofPerson())) };
    const version = createHash('sha1').update(JSON.stringify([next, seen, files.map((f) => f.stamp)])).digest('hex').slice(0, 12);
    if (version === library.version) return;
    songs = around.songs;
    library = { ...next, version };
    events.send({ type: 'library', version });
  }

  const refresh = oneAtATime(() =>
    importChanges().catch((error) => {
      if (db.open) throw error; // When the server stops, the end of the import is not an error.
    }),
  );

  /** Other programs write the sources too, for example the analysis and VirtualDJ. */
  const look = setInterval(async () => {
    if (!db.open) return clearInterval(look);
    if ((await sources.state()) !== seen) await refresh().catch((error) => console.error('The library cannot be read again.', error));
  }, LOOK_EVERY).unref();

  function rowOf(id: TrackId) {
    const row = oneRow.get(id);
    if (!row) throw new UserError(said('server_track_unknown'), 404);
    return row;
  }

  return {
    read: () => library,
    track(id) {
      const { path, analysis } = rowOf(id);
      const detail = JSON.parse(gunzipSync(analysis).toString()) as StoredDetail;
      return { id, path, ...detail, virtualDjCues: songs.get(id)?.cues ?? [] };
    },
    pathOf: (id) => rowOf(id).path,
    refresh,
  };
}

/** `imported` is the first import. A page that comes before its end waits for it. */
export function registerLibrary(server: FastifyInstance, library: LibraryStore, imported: Promise<void>) {
  let ready = { version: '', body: Buffer.from(JSON.stringify(EMPTY)) };
  server.get('/api/library', async (_request, reply) => {
    await imported;
    const current = library.read();
    if (ready.version !== current.version) ready = { version: current.version, body: Buffer.from(JSON.stringify(current)) };
    return reply.type('application/json; charset=utf-8').send(ready.body);
  });
  server.get<{ Params: { id: TrackId } }>('/api/tracks/:id', async (request) => library.track(request.params.id));
}
