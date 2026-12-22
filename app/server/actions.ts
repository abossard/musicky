import type { Action, SessionState } from '../core/types';

type Check = (value: unknown) => boolean;

const MANY = 20_000;
const whole: Check = (v) => Number.isSafeInteger(v);
const flag: Check = (v) => typeof v === 'boolean';
const text: Check = (v) => typeof v === 'string' && v.trim() !== '' && v.length <= 1000;
const optional = (check: Check): Check => (v) => v === undefined || check(v);
const list = (check: Check, least = 0): Check => (v) => Array.isArray(v) && v.length >= least && v.length <= MANY && v.every(check);
const map = (check: Check): Check => (v) => isPlain(v) && Object.values(v).every(check);
const shape = (fields: Record<string, Check>): Check => (v) => isPlain(v) && Object.entries(fields).every(([name, check]) => check(v[name]));

const isPlain = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

const names = list(text);
const ids = list(text, 1);
const set = list(shape({ id: text, phase: text }));
const targets = shape({ hidden: flag, visible: flag, cues: flag, list: flag });
const state = shape({
  scope: names,
  phases: list(text, 1),
  set,
  tags: map(names),
  groups: shape({ names: map(text), moves: map(whole), added: list(whole), merged: optional(map(whole)) }),
  targets,
});

const ACTIONS: Record<Action['type'], Check> = {
  scope: shape({ folders: names }),
  add: shape({ ids, at: optional(whole), phase: optional(text) }),
  remove: shape({ ids }),
  move: shape({ ids, to: whole, phase: optional(text) }),
  phase: shape({ ids, phase: text }),
  replaceSet: shape({ set }),
  addPhase: shape({ name: text, at: optional(whole) }),
  renamePhase: shape({ from: text, to: text }),
  removePhase: shape({ name: text }),
  movePhase: shape({ name: text, to: whole }),
  tag: shape({ ids, tag: text, on: flag, before: map(names) }),
  renameGroup: shape({ group: whole, name: text }),
  mergeGroup: shape({ from: whole, into: whole }),
  splitGroup: shape({ into: whole, ids, name: text }),
  targets: shape({ targets }),
  restore: shape({ state, name: text }),
};

/** Does this data from the browser have the form of an action? */
export const isAction = (value: unknown): value is Action =>
  isPlain(value) && Object.hasOwn(ACTIONS, String(value.type)) && ACTIONS[value.type as Action['type']](value);

const unique = (items: string[]) => new Set(items).size === items.length;

/** A good state has each track and each phase one time, and each track has a phase from the list. */
export const isConsistent = ({ set, phases }: SessionState) =>
  unique(phases) && unique(set.map((s) => s.id)) && set.every((s) => phases.includes(s.phase));
