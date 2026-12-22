import 'dotenv/config';
import { db } from '../db';

const client = db();

client.exec(`
  CREATE TABLE IF NOT EXISTS phase_order (
    phase_name TEXT PRIMARY KEY,
    sort_order INTEGER NOT NULL DEFAULT 0
  );
`);
