import 'dotenv/config';
import { db } from '../db';

const client = db();

/**
 * SQLite Schema for library settings
 */
client.exec(`
  CREATE TABLE IF NOT EXISTS library_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    base_folder TEXT,
    phases TEXT
  );
`);

// Add phases column if it doesn't exist (for existing databases)
try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN phases TEXT;`);
} catch (error) {
  // Column might already exist, ignore the error
}

// Add keep_play_head column if it doesn't exist (for existing databases)
try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN keep_play_head INTEGER DEFAULT 0;`);
} catch (error) {
  // Column might already exist, ignore the error
}

// Add sort/filter persistence columns
try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN sort_field TEXT DEFAULT 'date_added';`);
} catch (_e) { /* already exists */ }

try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN sort_direction TEXT DEFAULT 'desc';`);
} catch (_e) { /* already exists */ }

try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN genre_filter TEXT DEFAULT '[]';`);
} catch (_e) { /* already exists */ }

try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN mood_filter TEXT DEFAULT '[]';`);
} catch (_e) { /* already exists */ }

export const setBaseFolder = `
  INSERT INTO library_settings (id, base_folder)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET base_folder = excluded.base_folder;
`;

export const getBaseFolder = `
  SELECT base_folder FROM library_settings WHERE id = 1;
`;

export const setPhases = `
  INSERT INTO library_settings (id, phases)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET phases = excluded.phases;
`;

export const getPhases = `
  SELECT phases FROM library_settings WHERE id = 1;
`;

export const setKeepPlayHead = `
  INSERT INTO library_settings (id, keep_play_head)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET keep_play_head = excluded.keep_play_head;
`;

export const getKeepPlayHead = `
  SELECT keep_play_head FROM library_settings WHERE id = 1;
`;

export const setSortField = `
  INSERT INTO library_settings (id, sort_field)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET sort_field = excluded.sort_field;
`;

export const getSortField = `
  SELECT sort_field FROM library_settings WHERE id = 1;
`;

export const setSortDirection = `
  INSERT INTO library_settings (id, sort_direction)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET sort_direction = excluded.sort_direction;
`;

export const getSortDirection = `
  SELECT sort_direction FROM library_settings WHERE id = 1;
`;

export const setGenreFilter = `
  INSERT INTO library_settings (id, genre_filter)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET genre_filter = excluded.genre_filter;
`;

export const getGenreFilter = `
  SELECT genre_filter FROM library_settings WHERE id = 1;
`;

export const setMoodFilter = `
  INSERT INTO library_settings (id, mood_filter)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET mood_filter = excluded.mood_filter;
`;

export const getMoodFilter = `
  SELECT mood_filter FROM library_settings WHERE id = 1;
`;

// Preview start offset (seconds into song to start preview on shift+hover)
try {
  client.exec(`ALTER TABLE library_settings ADD COLUMN preview_start_offset INTEGER DEFAULT 25;`);
} catch (_e) { /* already exists */ }

export const setPreviewStartOffset = `
  INSERT INTO library_settings (id, preview_start_offset)
  VALUES (1, ?)
  ON CONFLICT(id) DO UPDATE SET preview_start_offset = excluded.preview_start_offset;
`;

export const getPreviewStartOffset = `
  SELECT preview_start_offset FROM library_settings WHERE id = 1;
`;
