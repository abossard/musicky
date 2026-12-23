import { tidy } from './edits';
import { linkId } from './graph';
import { count, sameData } from './session';
import type { Action, GroupId, Groups, OneAction, Person, PersonPatch } from './types';

/* The layer of the person: what they know about the songs, for all sessions. `layers.ts` puts it on top of the library. */

export const EMPTY_PERSON: Person = { edits: {}, links: {}, tags: {}, covers: {}, orders: {}, groups: { names: {}, moves: {}, added: [] } };

const RECORDS = ['edits', 'links', 'tags', 'covers', 'orders'] as const;

/** What changed: the touched entries only, with their old and their new values. */
export interface PersonChange {
  before: PersonPatch;
  after: PersonPatch;
}

/** The layer after an action. It is the same object when the action does not change this layer. */
export const applyToPerson = (person: Person, action: Action): Person =>
  action.type === 'together' ? action.actions.reduce(applyToPerson, person) : withPatch(person, patchOf(person, action));

function patchOf(person: Person, action: OneAction): PersonPatch {
  const { tags, groups } = person;
  switch (action.type) {
    case 'edit':
      return { edits: Object.fromEntries(Object.entries(action.edits).map(([id, edit]) => [id, edit && tidy(edit)])) };
    case 'link': {
      const { from, to } = action.link;
      return from === to ? {} : { links: { [linkId(from, to)]: action.link } };
    }
    case 'unlink':
      return { links: { [linkId(action.from, action.to)]: null } };
    case 'tag': {
      const { ids, tag, on, before } = action;
      const present = (id: string) => tags[id] ?? before[id] ?? [];
      const changed = ids.filter((id) => present(id).includes(tag) !== on);
      return { tags: Object.fromEntries(changed.map((id) => [id, on ? [...present(id), tag] : present(id).filter((t) => t !== tag)])) };
    }
    case 'resetTags':
      return { tags: Object.fromEntries(action.ids.map((id) => [id, null])) };
    case 'cover':
      return { covers: Object.fromEntries(action.ids.map((id) => [id, action.from === 'file' ? 'file' : null])) };
    case 'order':
      return { orders: action.orders };
    case 'renameGroup':
      return { groups: { ...groups, names: { ...groups.names, [action.group]: action.name } } };
    case 'mergeGroup':
      return { groups: merge(groups, action.from, action.into) };
    case 'splitGroup':
      return {
        groups: withoutEmpty({
          ...groups,
          names: { ...groups.names, [action.into]: action.name },
          moves: { ...groups.moves, ...Object.fromEntries(action.ids.map((id) => [id, action.into])) },
          added: [...new Set([...groups.added, action.into])],
        }),
      };
    default:
      return {};
  }
}

/** The layer with new values for some entries. All other entries keep their objects. */
export function withPatch(person: Person, patch: PersonPatch): Person {
  let next = person;
  for (const part of RECORDS) {
    const changed = Object.entries(patch[part] ?? {}).filter(([key, value]) => !sameData(person[part][key] ?? null, value));
    if (!changed.length) continue;
    const entries: Record<string, unknown> = { ...person[part] };
    for (const [key, value] of changed) {
      if (value === null) delete entries[key];
      else entries[key] = value;
    }
    next = { ...next, [part]: entries };
  }
  return patch.groups && !sameData(person.groups, patch.groups) ? { ...next, groups: patch.groups } : next;
}

/** Null when both have the same data. */
export function difference(before: Person, after: Person): PersonChange | null {
  const change: PersonChange = { before: {}, after: {} };
  const put = (part: keyof Person, old: unknown, now: unknown) => {
    Object.assign(change.before, { [part]: old });
    Object.assign(change.after, { [part]: now });
  };
  for (const part of RECORDS) {
    const [old, now]: Record<string, unknown>[] = [before[part], after[part]];
    if (old === now) continue;
    const touched = Object.keys({ ...old, ...now }).filter((key) => !sameData(old[key], now[key]));
    const values = (entries: Record<string, unknown>) => Object.fromEntries(touched.map((key) => [key, entries[key] ?? null]));
    if (touched.length) put(part, values(old), values(now));
  }
  if (!sameData(before.groups, after.groups)) put('groups', before.groups, after.groups);
  return Object.keys(change.after).length ? change : null;
}

/**
 * Undo is a replay from `after` to `before`, redo is the other direction. An entry that has a different value than `from` changed later.
 * It stays, and `stays` names it in words that fit into "... stays".
 */
export function replay(person: Person, from: PersonPatch, to: PersonPatch): { patch: PersonPatch; stays: string | null } {
  const patch: PersonPatch = {};
  const later: Record<keyof Person, number> = { edits: 0, links: 0, tags: 0, covers: 0, orders: 0, groups: 0 };
  for (const part of RECORDS) {
    const open = Object.entries(to[part] ?? {}).filter(([key, value]) => !sameData(person[part][key] ?? null, value));
    const free = open.filter(([key]) => sameData(person[part][key] ?? null, from[part]?.[key]));
    later[part] = open.length - free.length;
    if (free.length) Object.assign(patch, { [part]: Object.fromEntries(free) });
  }
  if (to.groups && !sameData(person.groups, to.groups)) {
    if (sameData(person.groups, from.groups)) patch.groups = to.groups;
    else later.groups = 1;
  }
  const names = [
    later.edits && `the edit of ${count(later.edits, 'track')}`,
    later.links && count(later.links, 'link'),
    later.tags && `the tags of ${count(later.tags, 'track')}`,
    later.covers && `the picture of ${count(later.covers, 'track')}`,
    later.orders && 'the order of the sources',
    later.groups && 'the change of the sound groups',
  ].filter((name) => name !== 0);
  return { patch, stays: names.length ? names.join(', ') : null };
}

/** All that went into `from` goes into `into`. */
function merge(groups: Groups, from: GroupId, into: GroupId): Groups {
  if (from === into) return groups;
  const follow = (targets: Record<string, GroupId>) => Object.fromEntries(Object.entries(targets).map(([key, to]) => [key, to === from ? into : to]));
  const merged: Record<GroupId, GroupId> = { ...follow(groups.merged ?? {}), [from]: into };
  delete merged[into]; // The group is itself again.
  return withoutEmpty({ ...groups, moves: follow(groups.moves), merged });
}

/** A group that the person made goes away with its last track. Its number can come back later with other tracks. */
function withoutEmpty(groups: Groups): Groups {
  const used = new Set([...Object.values(groups.moves), ...Object.values(groups.merged ?? {})]);
  const gone = groups.added.filter((id) => !used.has(id));
  if (!gone.length) return groups;
  const merged = Object.fromEntries(Object.entries(groups.merged ?? {}).filter(([from]) => !gone.includes(Number(from))));
  return { ...groups, added: groups.added.filter((id) => used.has(id)), merged };
}
