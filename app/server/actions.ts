import { MOST_BARS } from '../core/change';
import type { Part } from '../core/edits';
import { LABELS, PAD_PLACES, type Action, type SessionState } from '../core/types';

type Check = (value: unknown) => boolean;

const MANY = 20_000;
const whole: Check = (v) => Number.isSafeInteger(v);
const flag: Check = (v) => typeof v === 'boolean';
const text: Check = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;
const optional = (check: Check): Check => (v) => v === undefined || check(v);
const list = (check: Check, least = 0): Check => (v) => Array.isArray(v) && v.length >= least && v.length <= MANY && v.every(check);
const map = (check: Check, least = 0): Check => (v) => isPlain(v) && list(check, least)(Object.values(v));
const between = (low: number, high: number): Check => (v) => typeof v === 'number' && v >= low && v <= high;
const oneOf = (...values: unknown[]): Check => (v) => values.includes(v);
const orNull = (check: Check): Check => (v) => v === null || check(v);
const shape = (fields: Record<string, Check>): Check => (v) => isPlain(v) && Object.entries(fields).every(([name, check]) => check(v[name]));

const isValue: Check = (v) => (typeof v === 'string' && v.length <= 1000) || typeof v === 'number' || isSaid(v) || list(isValue)(v);
/** A text as data, see said.ts. */
const isSaid: Check = (v) => isPlain(v) && text(v.say) && optional(map(isValue))(v.values);

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const names = list(text);
const ids = list(text, 1);
const set = list(shape({ id: text, phase: text, aside: optional(oneOf(true)) }));
const targets = shape({ hidden: flag, visible: flag, cues: flag, list: flag, grids: optional(flag), outside: optional(flag) });
const wish = shape({ minutes: between(1, 24 * 60), energy: list(between(1, 10), 2) });
const state = shape({ scope: names, phases: list(text, 1), set, targets, wish });
/** A place in a song, in seconds. A beat grid can start a moment before the file. */
const seconds = between(-10, 24 * 3600);
const edit = shape({
  grid: optional(shape({ source: oneOf('virtualdj', 'person'), bpm: between(20, 400), period: between(0.1, 5), firstDownbeat: seconds })),
  sections: optional(list((v) => shape({ label: oneOf(...LABELS), start: seconds, end: seconds })(v) && (v as Part).start < (v as Part).end, 1)),
});
const link = shape({ from: text, to: text, out: orNull(seconds), in: orNull(seconds), bars: optional(between(1, MOST_BARS)), rating: oneOf(1, 2, 3), note: (v) => typeof v === 'string' && v.length <= 1000 });

const ACTIONS: Record<Action['type'], Check> = {
  scope: shape({ folders: names }),
  add: shape({ ids, at: optional(whole), phase: optional(text), aside: optional(flag) }),
  remove: shape({ ids }),
  move: shape({ ids, to: whole, phase: optional(text) }),
  phase: shape({ ids, phase: text }),
  replaceSet: shape({ set }),
  route: shape({ ids: names }),
  aside: shape({ ids, aside: flag }),
  wish: shape({ wish }),
  addPhase: shape({ name: text, at: optional(whole) }),
  renamePhase: shape({ from: text, to: text }),
  removePhase: shape({ name: text }),
  movePhase: shape({ name: text, to: whole }),
  edit: shape({ edits: map(orNull(edit), 1) }),
  link: shape({ link }),
  unlink: shape({ from: text, to: text }),
  resetTags: shape({ ids }),
  cover: shape({ ids, from: oneOf('file', 'artwork') }),
  order: shape({ orders: map(orNull(list(text, 1)), 1) }),
  tag: shape({ ids, tag: text, on: flag, before: map(names) }),
  padRow: shape({ row: oneOf(0, 1, 2), to: shape({ name: (v) => text(v) || isSaid(v), words: (v) => list(orNull(text))(v) && (v as unknown[]).length === PAD_PLACES }) }),
  answerWord: shape({ ids, word: text }),
  answerOffers: shape({ ids, link: flag }),
  targets: shape({ targets }),
  restore: shape({ state, name: text }),
  together: shape({ name: (v) => text(v) || isSaid(v), actions: list((v) => isAction(v) && v.type !== 'together', 1) }),
};

/** Does this data from the browser have the form of an action? */
export const isAction = (value: unknown): value is Action =>
  isPlain(value) && Object.hasOwn(ACTIONS, String(value.type)) && ACTIONS[value.type as Action['type']](value);

const unique = (items: string[]) => new Set(items).size === items.length;

/** A good state has each track and each phase one time, and each track has a phase from the list. */
export const isConsistent = ({ set, phases }: SessionState) =>
  unique(phases) && unique(set.map((s) => s.id)) && set.every((s) => phases.includes(s.phase));
