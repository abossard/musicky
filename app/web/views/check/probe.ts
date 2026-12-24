import { barAt } from '../../../core/bars';
import type { Key, Said } from '../../../core/said';
import { LABELS, type Grid, type Label, type Probe, type Round, type Section, type Track } from '../../../core/types';

/** The sections that a question names. */
const NAMED: Partial<Record<Key, Label[]>> = {
  server_question_drop_start: ['drop'],
  server_question_buildup_start: ['buildup'],
  server_question_breakdown_start: ['breakdown'],
  server_question_buildup_before: ['buildup', 'drop'],
  server_question_is_intro: ['intro'],
  server_question_is_buildup: ['buildup'],
  server_question_is_drop: ['drop'],
  server_question_is_breakdown: ['breakdown'],
  server_question_is_outro: ['outro'],
};
const namedIn = (prompt: Said | string): Label[] => (typeof prompt === 'string' ? [] : (NAMED[prompt.say] ?? []));

/** Bars in the picture. A longer excerpt makes the picture longer. */
const SHOWN = 16;

export const isAboutGrid = (probe: Probe) => probe.kind === 'grid' || probe.plays.some((play) => play.clickShift != null);

/** The next question without an answer, first after `index`, then from the start. The number of questions when there is none. */
export function nextOpen({ probes }: Round, index: number): number {
  const order = probes.map((_, i) => (index + 1 + i) % probes.length);
  return order.find((i) => probes[i].answer == null) ?? probes.length;
}

export const withAnswer = (round: Round, id: string, answer: string | null): Round => ({
  ...round,
  probes: round.probes.map((probe) => (probe.id === id ? { ...probe, answer } : probe)),
});

export const markBar = (grid: Grid, mark: number | null) => (mark == null ? null : Math.round(barAt(grid, mark)));

/** The bars of one excerpt: from, to (without the last). */
export function excerptBars(grid: Grid, play: { start: number; end: number }): [number, number] {
  return [barAt(grid, play.start), barAt(grid, play.end)];
}

/** The bars to show: all excerpts of the question in the middle, with some bars around them. */
export function shownBars(probe: Probe, track: Track): [number, number] {
  const excerpts = probe.plays.map((play) => excerptBars(track.grid, play));
  const first = Math.max(0, Math.floor(Math.min(...excerpts.map(([from]) => from)) + 0.1));
  const last = Math.ceil(Math.max(...excerpts.map(([, to]) => to)) - 0.1);
  const count = Math.min(track.bars, Math.max(SHOWN, last - first));
  const from = Math.max(0, Math.min(track.bars - count, first - Math.floor((count - (last - first)) / 2)));
  return [from, from + count];
}

/**
 * The sections that the person may see. A section that the question itself names is no secret.
 * All others could guide the answer, so they show only after it.
 */
export function visibleSections(probe: Probe, { sections, grid }: Track): Section[] {
  if (probe.answer != null) return sections;
  if (probe.question !== 'yesno' && probe.question !== 'label') return [];
  const bar = markBar(grid, probe.plays[0].mark);
  return sections.filter((s) => s.start === bar && namedIn(probe.prompt).includes(s.label)).map((s) => ({ ...s, confidence: null }));
}

/** An answer that names a bar. The bar at the marker means yes. */
export function barAnswer(probe: Probe, grid: Grid, bar: number): string {
  const canAgree = probe.options.some((option) => option.value === 'yes');
  return canAgree && bar === markBar(grid, probe.plays[0].mark) ? 'yes' : `bar:${bar}`;
}

export const answeredBar = (answer: string | null) => (answer?.startsWith('bar:') ? Number(answer.slice(4)) : null);
export const answeredLabel = (answer: string | null) => LABELS.find((label) => answer === `is:${label}`) ?? null;

/** For "Is this part a drop?" with the answer No: the names that it can have. */
export function otherLabels(probe: Probe): Label[] {
  if (probe.question !== 'label' || isAboutGrid(probe)) return [];
  return LABELS.filter((label) => !namedIn(probe.prompt).includes(label));
}

const KEYS: Record<string, string> = { yes: 'Y', no: 'N', none: 'N', neither: 'N', skip: 'S', a: 'A', b: 'B' };
export const keyOf = (value: string) => KEYS[value] ?? null;

/** A press just after the next question came is for the question before. Null: it does not change that answer, so it is a double press. */
export function lateAnswer(before: Probe, key: string | null): string | null {
  const value = before.options.find((option) => keyOf(option.value) === key)?.value;
  const given = answeredLabel(before.answer) ? 'no' : before.answer;
  return key && value !== undefined && value !== given ? value : null;
}

export interface RoundCount {
  given: number;
  open: number;
  unsure: number;
}

export function countAnswers({ probes }: Round): RoundCount {
  const given = probes.filter((probe) => probe.answer != null);
  return { given: given.length, open: probes.length - given.length, unsure: given.filter((probe) => probe.answer === 'skip').length };
}
