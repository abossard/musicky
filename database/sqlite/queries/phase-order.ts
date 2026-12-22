import { db } from '../db.js';

export function readPhaseOrder(): { phaseName: string; sortOrder: number }[] {
  const stmt = db().prepare('SELECT phase_name, sort_order FROM phase_order ORDER BY sort_order ASC');
  return stmt.all() as { phaseName: string; sortOrder: number }[];
}

export function savePhaseOrder(phases: string[]): void {
  const client = db();
  const del = client.prepare('DELETE FROM phase_order');
  const ins = client.prepare('INSERT INTO phase_order (phase_name, sort_order) VALUES (?, ?)');

  const txn = client.transaction(() => {
    del.run();
    phases.forEach((name, idx) => ins.run(name, idx));
  });
  txn();
}
