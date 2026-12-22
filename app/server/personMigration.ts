import type { Database } from './database';

type Entries = Record<string, unknown>;
interface OldState extends Entries {
  tags?: Entries;
  groups?: { names: Entries; moves: Entries; added: number[] };
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const NO_GROUPS = { names: {}, moves: {}, added: [] };
const WISH = { minutes: 60, energy: [4, 5.5, 7, 8.5, 6] };

/** The change of tags and groups from one old state to the next one, as the steps keep it now. */
function changeBetween(before: OldState, after: OldState): string | null {
  const [old = {}, now = {}] = [before.tags, after.tags];
  const touched = Object.keys({ ...old, ...now }).filter((id) => !same(old[id], now[id]));
  const [groups, newGroups] = [before.groups ?? NO_GROUPS, after.groups ?? NO_GROUPS];
  const isRegrouped = !same(groups, newGroups);
  if (!touched.length && !isRegrouped) return null;
  const side = (tags: Entries, own: unknown) => ({
    ...(touched.length && { tags: Object.fromEntries(touched.map((id) => [id, tags[id] ?? null])) }),
    ...(isRegrouped && { groups: own }),
  });
  return JSON.stringify({ before: side(old, groups), after: side(now, newGroups) });
}

function withoutPerson(state: OldState): string {
  const rest = { ...state };
  delete rest.tags;
  delete rest.groups;
  return JSON.stringify({ ...rest, wish: WISH });
}

/**
 * Tags and sound groups were in each session. Now one layer has them for all sessions. The layer gets the tags of all sessions,
 * and the groups of the session that changed them last. The steps keep their changes, so undo still works.
 */
export function movePersonOutOfSessions(db: Database) {
  const steps = db.prepare<[number], { step: number; state: string }>('SELECT step, state FROM steps WHERE session = ? ORDER BY step');
  const putStep = db.prepare('UPDATE steps SET state = ?, person = ? WHERE session = ? AND step = ?');
  const tags: Record<string, string[]> = {};
  let groups: OldState['groups'];

  for (const session of db.prepare<[], { id: number; step: number }>('SELECT id, step FROM sessions ORDER BY updated, id').all()) {
    let before: OldState | null = null;
    for (const { step, state } of steps.all(session.id)) {
      const present = JSON.parse(state) as OldState;
      putStep.run(withoutPerson(present), before && changeBetween(before, present), session.id, step);
      before = present;
      if (step !== session.step) continue;
      for (const [id, own] of Object.entries(present.tags ?? {})) tags[id] = [...new Set([...(tags[id] ?? []), ...(own as string[])])];
      if (present.groups && !same(present.groups, NO_GROUPS)) groups = present.groups;
    }
  }
  const putSnapshot = db.prepare('UPDATE snapshots SET state = ? WHERE id = ?');
  for (const { id, state } of db.prepare<[], { id: number; state: string }>('SELECT id, state FROM snapshots').all()) putSnapshot.run(withoutPerson(JSON.parse(state)), id);

  const put = db.prepare('INSERT INTO person (part, key, value) VALUES (?, ?, ?)');
  for (const [id, own] of Object.entries(tags)) put.run('tags', id, JSON.stringify(own));
  if (groups) put.run('groups', '', JSON.stringify(groups));
}
