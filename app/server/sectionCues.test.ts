import { expect, test } from 'vitest';
import type { Label, Section } from '../core/types';
import { sectionCues } from './sectionCues';

const GRID = { bpm: 120, period: 0.5, firstDownbeat: 0.25, confidence: null };
const sections = (labels: Label[]): Section[] => labels.map((label, i) => ({ label, start: i * 8, end: i * 8 + 8, energy: 5, confidence: null, nominal: false }));

test.each<[string, Label[], string[]]>([
  ['a short track gets all sections', ['intro', 'buildup', 'drop', 'breakdown', 'drop', 'outro'], ['Intro', 'Buildup 1', 'Drop 1', 'Breakdown 1', 'Drop 2', 'Outro']],
  [
    'a long track gets the drops and the breakdowns first, with the numbers of the whole track',
    ['intro', 'breakdown', 'buildup', 'drop', 'breakdown', 'buildup', 'drop', 'breakdown', 'buildup', 'drop', 'outro'],
    ['Breakdown 1', 'Buildup 1', 'Drop 1', 'Breakdown 2', 'Buildup 2', 'Drop 2', 'Breakdown 3', 'Drop 3'],
  ],
])('%s', (_, labels, names) => {
  expect(sectionCues(GRID, sections(labels)).map((c) => c.name)).toEqual(names);
});
