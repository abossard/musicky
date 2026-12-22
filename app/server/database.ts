import Sqlite from 'better-sqlite3';

export type Database = Sqlite.Database;

/** Each entry runs once, in order. Never change an entry that is in use. Add a new one. */
const MIGRATIONS = [
  `
  CREATE TABLE tracks (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    row TEXT NOT NULL,          -- JSON: Track, without the fields that come from other tables
    analysis BLOB NOT NULL,     -- gzip JSON: the final analysis, the lanes and the peaks
    stamp TEXT NOT NULL         -- state of the source files at the last import
  );
  CREATE INDEX tracks_path ON tracks(path);
  CREATE TABLE library (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE sessions (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    step INTEGER NOT NULL DEFAULT 0,
    updated TEXT NOT NULL
  );
  CREATE TABLE steps (
    session INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    step INTEGER NOT NULL,
    label TEXT NOT NULL,
    state TEXT NOT NULL,        -- JSON: SessionState after the step
    at TEXT NOT NULL,
    PRIMARY KEY (session, step)
  );
  CREATE TABLE snapshots (
    id INTEGER PRIMARY KEY,
    session INTEGER NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    state TEXT NOT NULL,
    created TEXT NOT NULL
  );
  CREATE TABLE export_runs (
    id INTEGER PRIMARY KEY,
    session INTEGER REFERENCES sessions(id) ON DELETE SET NULL,
    at TEXT NOT NULL,
    list TEXT NOT NULL,
    result TEXT NOT NULL,       -- JSON: ExportRun
    backup TEXT NOT NULL,       -- folder with the data that restores the files
    undone INTEGER NOT NULL DEFAULT 0
  );
  `,
  `
  -- What Musicky wrote to VirtualDJ. All other cues and lists belong to the person.
  CREATE TABLE own_cues (track TEXT NOT NULL, name TEXT NOT NULL, time REAL NOT NULL, PRIMARY KEY (track, name, time)) WITHOUT ROWID;
  CREATE TABLE own_lists (name TEXT PRIMARY KEY COLLATE NOCASE, session INTEGER NOT NULL);
  `,
  `
  -- All contents of the lists that Musicky wrote. A list with other songs belongs to the person.
  DROP TABLE own_lists;
  CREATE TABLE own_lists (session INTEGER NOT NULL, name TEXT NOT NULL COLLATE NOCASE, songs TEXT NOT NULL, PRIMARY KEY (session, name, songs)) WITHOUT ROWID;
  `,
];

export function openDatabase(file: string): Database {
  const db = new Sqlite(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  const done = db.pragma('user_version', { simple: true }) as number;
  MIGRATIONS.slice(done).forEach((sql, i) =>
    db.transaction(() => {
      db.exec(sql);
      db.pragma(`user_version = ${done + i + 1}`);
    })(),
  );
  return db;
}
