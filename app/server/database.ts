import Sqlite from 'better-sqlite3';
import { movePersonOutOfSessions } from './personMigration';

export type Database = Sqlite.Database;

/** Each entry runs once, in order. Never change an entry that is in use. Add a new one. */
const MIGRATIONS: (string | ((db: Database) => void))[] = [
  `
  CREATE TABLE tracks (
    id TEXT PRIMARY KEY,
    path TEXT NOT NULL,
    row TEXT NOT NULL,          -- JSON: Track, without the fields that come from other tables
    analysis BLOB NOT NULL,     -- gzip JSON: the final analysis and the lanes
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
  `
  -- What the person knows about the songs, for all sessions: one row for each edit, link, offer and changed tag list.
  CREATE TABLE person (part TEXT NOT NULL, key TEXT NOT NULL, value TEXT NOT NULL, PRIMARY KEY (part, key)) WITHOUT ROWID;
  CREATE TABLE person_version (version INTEGER NOT NULL);
  INSERT INTO person_version VALUES (0);
  ALTER TABLE steps ADD COLUMN person TEXT;   -- JSON: PersonChange, or NULL when the step changed only the session
  `,
  movePersonOutOfSessions,
  `
  ALTER TABLE export_runs ADD COLUMN more TEXT;                                         -- name of the second list, or NULL
  ALTER TABLE export_runs ADD COLUMN state TEXT NOT NULL DEFAULT '{"is":"writing"}';    -- JSON: RunState
  UPDATE export_runs SET state = CASE
    WHEN undone THEN json_object('is', 'undone', 'written', result ->> 'written', 'failed', json(coalesce(result -> 'failed', '[]')))
    WHEN result ->> 'stopped' THEN json_object('is', 'failed')
    ELSE json_object('is', 'done', 'written', result ->> 'written', 'failed', json(coalesce(result -> 'failed', '[]')), 'changedFiles', json(coalesce(result -> 'canUndo', 'true'))) END;
  ALTER TABLE export_runs DROP COLUMN result;
  ALTER TABLE export_runs DROP COLUMN undone;
  -- The hidden tags that this database wrote or read. A tag that is not here comes from a different library.
  CREATE TABLE known_tags (track TEXT NOT NULL, written TEXT NOT NULL, PRIMARY KEY (track, written)) WITHOUT ROWID;
  -- The beat grids that Musicky wrote to VirtualDJ, as own_cues for the cues.
  CREATE TABLE own_grids (track TEXT NOT NULL, period REAL NOT NULL, phase REAL NOT NULL, PRIMARY KEY (track, period, phase)) WITHOUT ROWID;
  `,
  `
  -- The phases that Musicky wrote into the comments as hashtags. They are not tags of the person.
  CREATE TABLE own_phases (track TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY (track, word)) WITHOUT ROWID;
  -- Each tag that a file ever had, in lower case.
  CREATE TABLE file_words (track TEXT NOT NULL, word TEXT NOT NULL, PRIMARY KEY (track, word)) WITHOUT ROWID;
  `,
  `
  -- The id of a deleted session is never used again: a window can still have changes for that session.
  CREATE TABLE new_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, step INTEGER NOT NULL DEFAULT 0, updated TEXT NOT NULL);
  INSERT INTO new_sessions SELECT id, name, step, updated FROM sessions;
  DROP TABLE sessions;
  ALTER TABLE new_sessions RENAME TO sessions;
  `,
];

export function openDatabase(file: string): Database {
  const db = new Sqlite(file);
  db.pragma('journal_mode = WAL');
  // A migration can replace a table. With foreign keys, that deletes all rows that refer to it.
  db.pragma('foreign_keys = OFF');
  const done = db.pragma('user_version', { simple: true }) as number;
  MIGRATIONS.slice(done).forEach((entry, i) =>
    db.transaction(() => {
      if (typeof entry === 'string') db.exec(entry);
      else entry(db);
      db.pragma(`user_version = ${done + i + 1}`);
    })(),
  );
  db.pragma('foreign_keys = ON');
  return db;
}
