import { db } from '../db.js';

/** Get ordered song paths for a phase */
export function getPhaseOrder(phaseName: string): { filePath: string; position: number }[] {
  return db()
    .prepare('SELECT file_path AS filePath, position FROM phase_song_order WHERE phase_name = ? ORDER BY position ASC')
    .all(phaseName) as { filePath: string; position: number }[];
}

/** Get all phase orders at once (for bulk loading) */
export function getAllPhaseOrders(): { phaseName: string; filePath: string; position: number }[] {
  return db()
    .prepare('SELECT phase_name AS phaseName, file_path AS filePath, position FROM phase_song_order ORDER BY phase_name, position ASC')
    .all() as { phaseName: string; filePath: string; position: number }[];
}

/** Set position for a song in a phase (upsert) */
export function setPhasePosition(phaseName: string, filePath: string, position: number): void {
  db()
    .prepare('INSERT OR REPLACE INTO phase_song_order (phase_name, file_path, position) VALUES (?, ?, ?)')
    .run(phaseName, filePath, position);
}

/** Append a song to the end of a phase */
export function appendToPhase(phaseName: string, filePath: string): void {
  const client = db();
  const max = client
    .prepare('SELECT COALESCE(MAX(position), -1) AS m FROM phase_song_order WHERE phase_name = ?')
    .get(phaseName) as { m: number };
  client
    .prepare('INSERT OR REPLACE INTO phase_song_order (phase_name, file_path, position) VALUES (?, ?, ?)')
    .run(phaseName, filePath, max.m + 1);
}

/** Remove a song from a phase's order */
export function removeFromPhase(phaseName: string, filePath: string): void {
  db()
    .prepare('DELETE FROM phase_song_order WHERE phase_name = ? AND file_path = ?')
    .run(phaseName, filePath);
}

/** Swap two songs' positions within a phase */
export function swapPositions(phaseName: string, filePathA: string, filePathB: string): void {
  const client = db();
  const txn = client.transaction(() => {
    const a = client
      .prepare('SELECT position FROM phase_song_order WHERE phase_name = ? AND file_path = ?')
      .get(phaseName, filePathA) as { position: number } | undefined;
    const b = client
      .prepare('SELECT position FROM phase_song_order WHERE phase_name = ? AND file_path = ?')
      .get(phaseName, filePathB) as { position: number } | undefined;
    if (!a || !b) return;
    client
      .prepare('UPDATE phase_song_order SET position = ? WHERE phase_name = ? AND file_path = ?')
      .run(b.position, phaseName, filePathA);
    client
      .prepare('UPDATE phase_song_order SET position = ? WHERE phase_name = ? AND file_path = ?')
      .run(a.position, phaseName, filePathB);
  });
  txn();
}

/** Bulk set positions for an entire phase (replaces all existing) */
export function setPhaseOrderBulk(phaseName: string, filePaths: string[]): void {
  const client = db();
  const del = client.prepare('DELETE FROM phase_song_order WHERE phase_name = ?');
  const ins = client.prepare('INSERT INTO phase_song_order (phase_name, file_path, position) VALUES (?, ?, ?)');
  const txn = client.transaction(() => {
    del.run(phaseName);
    filePaths.forEach((fp, idx) => ins.run(phaseName, fp, idx));
  });
  txn();
}
