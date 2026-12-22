import { EMPTY_PERSON, withPatch } from '../core/person';
import type { PersonLayer, PersonNews, PersonPatch } from '../core/types';
import type { Database } from './database';

/** Keeps the layer of the person in the database. */
export interface PersonStore {
  read(): PersonLayer;
  /** Call it in a transaction. Null when the patch changes nothing. */
  write(patch: PersonPatch): PersonNews | null;
}

export function createPersonStore(db: Database): PersonStore {
  const versionNow = db.prepare<[], number>('SELECT version FROM person_version').pluck();
  const nextVersion = db.prepare('UPDATE person_version SET version = version + 1');
  const rows = db.prepare<[], { part: string; key: string; value: string }>('SELECT part, key, value FROM person');
  const put = db.prepare('INSERT OR REPLACE INTO person (part, key, value) VALUES (?, ?, ?)');
  const drop = db.prepare('DELETE FROM person WHERE part = ? AND key = ?');

  function load(version: number): PersonLayer {
    const patch: Record<string, unknown> = {};
    for (const { part, key, value } of rows.iterate()) {
      if (part === 'groups') patch.groups = JSON.parse(value);
      else ((patch[part] ??= {}) as Record<string, unknown>)[key] = JSON.parse(value);
    }
    return { version, person: withPatch(EMPTY_PERSON, patch) };
  }

  let known: PersonLayer | null = null;
  /** After a transaction that failed, the version in the database is the old one again. So the layer loads again. */
  function read(): PersonLayer {
    const version = versionNow.get()!;
    if (known?.version !== version) known = load(version);
    return known;
  }

  return {
    read,
    write(patch) {
      const { person, version } = read();
      const next = withPatch(person, patch);
      if (next === person) return null;
      const { groups, ...records } = patch;
      for (const [part, entries] of Object.entries(records)) {
        for (const [key, value] of Object.entries(entries)) {
          if (value === null) drop.run(part, key);
          else put.run(part, key, JSON.stringify(value));
        }
      }
      if (groups) put.run('groups', '', JSON.stringify(groups));
      nextVersion.run();
      known = { version: version + 1, person: next };
      return { version: version + 1, patch };
    },
  };
}
