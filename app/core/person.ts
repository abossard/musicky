import { tidy } from './edits';
import { linkId } from './graph';
import { said, type Said } from './said';
import { sameData } from './session';
import type { Action, OneAction, Person, PersonPatch } from './types';

/* The layer of the person: what they know about the songs, for all sessions. `layers.ts` puts it on top of the library. */

export const EMPTY_PERSON: Person = { edits: {}, links: {}, tags: {}, covers: {}, orders: {}, offers: {}, pad: {}, answered: {} };

const RECORDS = ['edits', 'links', 'tags', 'covers', 'orders', 'offers', 'pad', 'answered'] as const;

/** What changed: the touched entries only, with their old and their new values. */
export interface PersonChange {
  before: PersonPatch;
  after: PersonPatch;
}

/** The layer after an action. It is the same object when the action does not change this layer. */
export const applyToPerson = (person: Person, action: Action): Person =>
  action.type === 'together' ? action.actions.reduce(applyToPerson, person) : withPatch(person, patchOf(person, action));

function patchOf(person: Person, action: OneAction): PersonPatch {
  const { tags, links, offers, answered } = person;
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
    case 'padRow':
      return { pad: { [action.row]: action.to } };
    case 'answerWord':
      return { answered: Object.fromEntries(action.ids.map((id) => [id, [...new Set([...(answered[id] ?? []), action.word])]])) };
    case 'answerOffers': {
      const open = action.ids.filter((id) => offers[id]);
      const taken = Object.fromEntries(open.map((id) => [id, null]));
      return action.link ? { offers: taken, links: Object.fromEntries(open.map((id) => [id, links[id] ?? offers[id]])) } : { offers: taken };
    }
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
  return next;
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
  return Object.keys(change.after).length ? change : null;
}

/**
 * Undo is a replay from `after` to `before`, redo is the other direction. An entry that has a different value than `from` changed later.
 * It stays, and `stays` says which entries.
 */
export function replay(person: Person, from: PersonPatch, to: PersonPatch): { patch: PersonPatch; stays: Said | null } {
  const patch: PersonPatch = {};
  const later: Record<keyof Person, number> = { edits: 0, links: 0, tags: 0, covers: 0, orders: 0, offers: 0, pad: 0, answered: 0 };
  for (const part of RECORDS) {
    const open = Object.entries(to[part] ?? {}).filter(([key, value]) => !sameData(person[part][key] ?? null, value));
    const free = open.filter(([key]) => sameData(person[part][key] ?? null, from[part]?.[key]));
    later[part] = open.length - free.length;
    if (free.length) Object.assign(patch, { [part]: Object.fromEntries(free) });
  }
  const names = [
    later.edits && said('core_later_edits', { count: later.edits }),
    later.links && said('core_later_links', { count: later.links }),
    later.tags && said('core_later_tags', { count: later.tags }),
    later.covers && said('core_later_artwork', { count: later.covers }),
    later.orders && said('core_later_priority'),
    later.offers && said('core_later_file_links', { count: later.offers }),
    later.pad && said('core_later_pad'),
    later.answered && said('core_later_answers', { count: later.answered }),
  ].filter((name) => typeof name === 'object');
  return { patch, stays: names.length ? said('core_later_stays', { names }) : null };
}
