import { expect, it } from 'vitest';
import { barAt } from '../../core/bars';
import { changeGrid, type GridChange } from '../../core/edits';
import { differenceWords } from '../../core/gridDifference';
import type { Grid, Person, Track } from '../../core/types';
import { textOf } from '../words';
import { barStartsAt, gridQuestions, keepGrid, withTempo, type GridKind } from './grids';

const grid: Grid = { bpm: 120, period: 0.5, firstDownbeat: 0.5, confidence: 97 };
const changed = (...changes: GridChange[]) => changes.reduce<Grid>((g, change) => ({ ...changeGrid(g, change), confidence: null }), grid);

const track = (id: string, virtualDjGrid?: Grid) => ({ id, artist: 'Artist', title: id, grid, duration: 240, virtualDjGrid }) as Track;

it.each<[string, GridKind | null, Grid]>([
  ['same beats', null, changed({ beats: 8 }, { seconds: 0.004 })],
  ['bar 1 is 1 beat later', 'bar 1', changed({ beats: 1 }, { seconds: 0.003 })],
  ['bar 1 is 2 beats later and all beats 12 ms earlier', 'bar 1', changed({ beats: 2 }, { seconds: -0.012 })],
  ['bar 1 is 1 beat earlier', 'bar 1', changed({ beats: -1 })],
  ['all beats 28 ms later', 'beats', changed({ seconds: 0.028 })],
  ['half tempo', 'tempo', changed({ bpm: 60 })],
  ['double tempo', 'tempo', changed({ bpm: 240.2 })],
  ['0.3 BPM slower', 'tempo', changed({ bpm: 119.7 })],
  ['4 BPM faster', 'tempo', changed({ bpm: 124 })],
])('%s', (words, kind, other) => {
  expect(textOf(differenceWords(grid, other, 240))).toBe(words);
  expect(gridQuestions([track('a', other)], {})[0]?.kind ?? null).toBe(kind);
});

it('asks only about tracks without a decision, and one time for the copies of a file', () => {
  const later = changed({ beats: 1 });
  const edits: Person['edits'] = { kept: { grid: keepGrid(grid) }, sections: { sections: [] } };
  const tracks = [track('unknown'), track('same', grid), track('kept', later), track('sections', later), track('open', later)];
  expect(gridQuestions(tracks, edits).map((q) => q.track.id)).toEqual(['sections', 'open']);
  const file = (id: string, change: Partial<Track> = {}, other = later) => ({ ...track(id, other), title: 'one', sound: 'aaaa', ...change });
  const files = [file('one'), file('copy'), file('other-difference', {}, changed({ beats: 2 })), file('other-sound', { sound: 'bbbb' }), file('other-title', { title: 'one (Remix)' })];
  expect(gridQuestions(files, {}).map((q) => [q.track.id, ...q.copies.map((t) => t.id)])).toEqual([['other-difference'], ['one', 'copy'], ['other-sound'], ['other-title']]);
});

it.each([
  ['on a bar', 8.5, 0],
  ['a moment before the second beat', 8.95, 1],
  ['on the last beat', 10, 3],
  ['before the first bar', 0.02, -1],
])('bar 1 %s', (_, seconds, beats) => expect(barStartsAt(grid, seconds).firstDownbeat).toBeCloseTo(0.5 + beats * 0.5));

it('a new tempo keeps the bar under the playhead', () => {
  const half = { ...withTempo(grid, 60, 100.7), confidence: null };
  expect(half.period).toBe(1);
  expect(barAt(half, 100.5) % 1).toBeCloseTo(0);
});
