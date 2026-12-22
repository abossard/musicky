import { describe, expect, test } from 'vitest';
import { compareGrids, moveSection, nameSection, removeSection, shiftBeats, shiftSeconds, splitSection, startsOf, tidy, withEdit, withTempo, type SectionStart } from './edits';
import type { Label, Section, Track } from './types';

const section = (label: Label, start: number, end: number): Section => ({ label, start, end, energy: 5, confidence: 80, nominal: false });
/** 120 BPM: a bar takes 2 seconds. */
const track = {
  id: 'a', duration: 64.5, bars: 32, loud: '4'.repeat(8) + '9'.repeat(16) + '2'.repeat(8), grid: { bpm: 120, period: 0.5, firstDownbeat: 0.5, confidence: 97 },
  sections: [section('intro', 0, 8), section('drop', 8, 24), section('outro', 24, 32)],
} as Track;
const shape = (t: Track) => t.sections.map((s) => `${s.label} ${s.start}-${s.end}`).join(', ');
const edited = (sections: SectionStart[]) => withEdit(track, { sections });

test('without an edit, the original comes back unchanged', () => {
  const before = JSON.stringify(track);
  withEdit(track, { sections: moveSection(track, 1, 12), grid: shiftBeats(track.grid, 2) });
  expect(JSON.stringify(track)).toBe(before);
  expect(withEdit(track, undefined)).toBe(track);
  expect(tidy({ grid: undefined, sections: undefined })).toBeNull();
});

describe('sections', () => {
  test.each<[string, SectionStart[], string]>([
    ['move a start', moveSection(track, 1, 12), 'intro 0-12, drop 12-24, outro 24-32'],
    ['a start stops before its neighbours', moveSection(track, 1, 40), 'intro 0-23, drop 23-24, outro 24-32'],
    ['the first section stays at the start', moveSection(track, 0, 5), 'intro 0-8, drop 8-24, outro 24-32'],
    ['a new name', nameSection(track, 0, 'buildup'), 'buildup 0-8, drop 8-24, outro 24-32'],
    ['split', splitSection(track, 16, 'breakdown'), 'intro 0-8, drop 8-16, breakdown 16-24, outro 24-32'],
    ['split at a start changes nothing', splitSection(track, 8, 'breakdown'), 'intro 0-8, drop 8-24, outro 24-32'],
    ['remove', removeSection(track, 1), 'intro 0-24, outro 24-32'],
    ['remove the first', removeSection(track, 0), 'drop 0-24, outro 24-32'],
  ])('%s', (_, starts, wanted) => expect(shape(edited(starts))).toBe(wanted));

  test('only the changed start loses its confidence, and the energy follows the sound', () => {
    const result = edited(moveSection(track, 2, 20));
    expect(result.sections.map((s) => s.confidence)).toEqual([80, 80, null]);
    expect(result.sections.map((s) => s.energy)).toEqual([4, 10, 5]);
  });
});

describe('beat grid', () => {
  test('sections and loudness stay at their time when bar 1 moves', () => {
    const later = withEdit(track, { grid: shiftBeats(track.grid, 2) });
    expect(later.grid.firstDownbeat).toBeCloseTo(1.5);
    expect(startsOf(later).slice(1).map((s) => s.at)).toEqual([17.5, 49.5]);
    expect(later.bars).toBe(32);
  });

  test('edited sections stay at their time under a new grid', () => {
    const sections = moveSection(track, 1, 12);
    const both = withEdit(track, { sections, grid: { source: 'virtualdj', bpm: 60, period: 1, firstDownbeat: 0.5 } });
    expect(shape(both)).toBe('intro 0-6, drop 6-12, outro 12-16');
  });

  test.each([
    ['the same grid', shiftBeats(track.grid, 4), { bar1: 0, offset: 0, tempo: 0, same: true }],
    ['bar 1 two beats later', shiftBeats(track.grid, 2), { bar1: 2, offset: 0, tempo: 0, same: false }],
    ['30 ms later', shiftSeconds(track.grid, 0.03), { bar1: 0, offset: 30, tempo: 0, same: false }],
    ['a different tempo', withTempo(track.grid, 122), { bar1: null, tempo: 2, same: false }],
  ])('compare: %s', (_, other, wanted) => {
    const { offset, tempo, ...rest } = compareGrids(track.grid, other, track.duration);
    const { offset: wantedOffset = offset, tempo: wantedTempo, ...wantedRest } = wanted as typeof wanted & { offset?: number };
    expect(rest).toEqual(wantedRest);
    expect(offset).toBeCloseTo(wantedOffset, 3);
    expect(tempo).toBeCloseTo(wantedTempo, 6);
  });
});
