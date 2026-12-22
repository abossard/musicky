import 'dotenv/config';
import { db } from '../db';

const client = db();

client.exec(`
  CREATE TABLE IF NOT EXISTS phase_song_order (
    phase_name TEXT NOT NULL,
    file_path TEXT NOT NULL,
    position INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (phase_name, file_path)
  );
`);

client.exec(`
  CREATE INDEX IF NOT EXISTS idx_phase_song_order_pos
  ON phase_song_order (phase_name, position);
`);
