import { expect, test } from 'vitest';
import { said } from '../../../core/said';
import type { Probe, Round, Section, Track } from '../../../core/types';
import { barAnswer, lateAnswer, nextOpen, otherLabels, shownBars, visibleSections } from './probe';

/** 120 BPM: one bar is 2 seconds. Bar 0 starts at 1 second. */
const at = (bar: number) => 1 + bar * 2;
const section = (label: Section['label'], start: number, end: number): Section => ({ label, start, end, energy: 5, confidence: 80, nominal: false });
const track = {
  grid: { bpm: 120, period: 0.5, firstDownbeat: 1, confidence: null },
  bars: 64,
  sections: [section('intro', 0, 16), section('breakdown', 16, 24), section('drop', 24, 56), section('outro', 56, 64)],
} as Track;

const probe = (change: Partial<Probe>, from = 22, to = 26, mark: number | null = 24): Probe => ({
  id: 'r1', track: 'a', title: '', prompt: said('server_question_drop_start'), question: 'yesno', kind: 'drop', bar: 24, confidence: 50, tap: true, answer: null,
  options: [{ value: 'yes', label: 'Yes' }, { value: 'none', label: 'Not in this clip' }, { value: 'skip', label: "Can't tell" }],
  plays: [{ id: 'main', start: at(from), end: at(to), mark: mark == null ? null : at(mark) }],
  ...change,
});
const locate = { question: 'locate', prompt: said('server_question_tap_drop') } as const;

test.each([
  { name: 'the section that the question names', given: probe({}), seen: ['drop'] },
  { name: 'only the drop when the buildup before it is the question', given: probe({ prompt: said('server_question_buildup_before') }), seen: ['drop'] },
  { name: 'nothing when the person looks for the bar', given: probe(locate, 20, 26, null), seen: [] },
  { name: 'nothing when two places compete', given: probe({ question: 'ab', prompt: said('server_question_which_marker') }), seen: [] },
  { name: 'nothing for a new part without a name', given: probe({ prompt: said('server_question_section_start') }), seen: [] },
  { name: 'all after the answer', given: probe({ ...locate, answer: 'bar:23' }, 20, 26, null), seen: ['intro', 'breakdown', 'drop', 'outro'] },
])('the picture shows $name', ({ given, seen }) => {
  const sections = visibleSections(given, track);
  expect(sections.map((s) => s.label)).toEqual(seen);
  if (given.answer == null) expect(sections.every((s) => s.confidence == null)).toBe(true);
});

test.each([
  { name: 'around a short excerpt', from: 22, to: 26, shown: [16, 32] },
  { name: 'at the start of the track', from: 0, to: 4, shown: [0, 16] },
  { name: 'at the end of the track', from: 60, to: 64, shown: [48, 64] },
  { name: 'of an excerpt that is longer', from: 10, to: 30, shown: [10, 30] },
])('the picture has the bars $name', ({ from, to, shown }) => {
  expect(shownBars(probe({}, from, to), track)).toEqual(shown);
});

test('the bar at the marker is the same answer as yes, but only when yes is a choice', () => {
  expect(barAnswer(probe({}), track.grid, 24)).toBe('yes');
  expect(barAnswer(probe({}), track.grid, 25)).toBe('bar:25');
  expect(barAnswer(probe({ ...locate, options: [{ value: 'none', label: '' }] }), track.grid, 24)).toBe('bar:24');
});

test('the answer no to a name asks for the correct name, not to a question about the beat', () => {
  const label = { question: 'label', kind: 'label', prompt: said('server_question_is_outro') } as const;
  expect(otherLabels(probe(label))).toEqual(['intro', 'buildup', 'drop', 'breakdown']);
  expect(otherLabels(probe({ ...label, kind: 'grid', prompt: said('server_question_clicks') }))).toEqual([]);
});

test.each([
  { answers: [null, null, null], after: -1, next: 0 },
  { answers: ['yes', null, null], after: 0, next: 1 },
  { answers: [null, 'yes', 'no'], after: 2, next: 0 },
  { answers: ['yes', 'yes', 'no'], after: 1, next: 3 },
])('after question $after with $answers comes question $next', ({ answers, after, next }) => {
  const round: Round = { number: 1, probes: answers.map((answer) => probe({ answer })) };
  expect(nextOpen(round, after)).toBe(next);
});

const ab: Partial<Probe> = { question: 'ab', prompt: said('server_question_which_marker'), options: [{ value: 'a', label: 'A' }, { value: 'neither', label: 'Neither' }] };

test.each([
  { name: 'no after yes corrects the answer', given: probe({ answer: 'yes' }, 22, 26), key: 'N', late: 'none' },
  { name: 'the same answer again is a double press', given: probe({ answer: 'yes' }), key: 'Y', late: null },
  { name: 'no after a named no is a double press', given: probe({ question: 'label', answer: 'is:drop', options: [{ value: 'no', label: 'No' }] }), key: 'N', late: null },
  { name: 'a tapped bar can change to none', given: probe({ ...locate, answer: 'bar:23', options: [{ value: 'none', label: '' }] }), key: 'N', late: 'none' },
  { name: 'b is no answer for a question with yes and no', given: probe({ answer: 'yes' }), key: 'B', late: null },
  { name: 'n is neither for two places', given: probe({ ...ab, answer: 'a' }), key: 'N', late: 'neither' },
  { name: 'a key without an answer changes nothing', given: probe({ answer: 'yes' }), key: null, late: null },
])('a press just after the next question came: $name', ({ given, key, late }) => {
  expect(lateAnswer(given, key)).toBe(late);
});
