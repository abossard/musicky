import type { TrackId } from '../../../core/types';

/** The tracks that the next command changes. The cursor is the one track that the keys start from. */
export interface Choice {
  cursor: TrackId | null;
  /** The other end of a range. */
  anchor: TrackId | null;
  chosen: ReadonlySet<TrackId>;
}

export const only = (id: TrackId | null): Choice => ({ cursor: id, anchor: id, chosen: new Set(id ? [id] : []) });

/** `ids` are all tracks of the set, in order. */
export function extend(choice: Choice, ids: TrackId[], id: TrackId): Choice {
  const anchor = choice.anchor && ids.includes(choice.anchor) ? choice.anchor : id;
  const [from, to] = [ids.indexOf(anchor), ids.indexOf(id)].sort((a, b) => a - b);
  return { cursor: id, anchor, chosen: new Set(ids.slice(from, to + 1)) };
}

export function toggle(choice: Choice, id: TrackId): Choice {
  const chosen = new Set(choice.chosen);
  if (!chosen.delete(id)) chosen.add(id);
  return chosen.size ? { cursor: id, anchor: id, chosen } : only(id);
}

/** Move the cursor. Without a cursor, start at the first or the last track. */
export function step(choice: Choice, ids: TrackId[], by: number, more: boolean): Choice {
  const at = choice.cursor ? ids.indexOf(choice.cursor) : -1;
  const next = ids[at < 0 ? (by > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, at + by))];
  return more ? extend(choice, ids, next) : only(next ?? null);
}

/** The choice after the set changed: tracks that left the set leave the choice too. */
export function keepPresent(choice: Choice, ids: TrackId[]): Choice {
  if ([...choice.chosen].every((id) => ids.includes(id)) && (!choice.cursor || ids.includes(choice.cursor))) return choice;
  const chosen = new Set([...choice.chosen].filter((id) => ids.includes(id)));
  const cursor = choice.cursor && ids.includes(choice.cursor) ? choice.cursor : ([...chosen][0] ?? null);
  return { cursor, anchor: cursor, chosen };
}

/** The track that gets the cursor when `removed` go away: the next one, or the last one. */
export function afterRemoval(ids: TrackId[], removed: ReadonlySet<TrackId>): TrackId | null {
  const last = ids.findLastIndex((id) => removed.has(id));
  return ids.slice(last + 1)[0] ?? ids.filter((id) => !removed.has(id)).at(-1) ?? null;
}
