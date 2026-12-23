import { describe, expect, test } from 'vitest';
import examples from '../../docs/song-corrections-examples.json';
import { barTime } from './bars';
import { changeGrid, changeSections, putOver, tidy, withEdit, type Part, type SectionChange, type TrackEdit } from './edits';
import { compareGrids, otherGrids } from './gridDifference';
import type { Label, Section, Track } from './types';

const section = (label: Label, start: number, end: number): Section => ({ label, start, end, energy: 5, confidence: 80, nominal: false });
/** 120 BPM: a bar takes 2 seconds. */
const track = {
  id: 'a', duration: 64.5, bars: 32, loud: '4'.repeat(8) + '9'.repeat(16) + '2'.repeat(8), grid: { bpm: 120, period: 0.5, firstDownbeat: 0.5, confidence: 97 },
  sections: [section('intro', 0, 8), section('drop', 8, 24), section('outro', 24, 32)],
} as Track;
const shape = (t: Track) => t.sections.map((s) => `${s.label} ${s.start}-${s.end}`).join(', ');
const edited = (sections: Part[]) => withEdit(track, { sections });

test('without an edit, the original comes back unchanged', () => {
  const before = JSON.stringify(track);
  withEdit(track, { sections: changeSections(track, { type: 'move', index: 1, bar: 12 }), grid: changeGrid(track.grid, { beats: 2 }) });
  expect(JSON.stringify(track)).toBe(before);
  expect(withEdit(track, undefined)).toBe(track);
  expect(tidy({ grid: undefined, sections: undefined })).toBeNull();
});

describe('sections', () => {
  test.each<[string, SectionChange, string]>([
    ['move a start', { type: 'move', index: 1, bar: 12 }, 'intro 0-12, drop 12-24, outro 24-32'],
    ['a start stops before its neighbours', { type: 'move', index: 1, bar: 40 }, 'intro 0-23, drop 23-24, outro 24-32'],
    ['the first section stays at the start', { type: 'move', index: 0, bar: 5 }, 'intro 0-8, drop 8-24, outro 24-32'],
    ['a new name', { type: 'name', index: 0, label: 'buildup' }, 'buildup 0-8, drop 8-24, outro 24-32'],
    ['split', { type: 'split', bar: 16, label: 'breakdown' }, 'intro 0-8, drop 8-16, breakdown 16-24, outro 24-32'],
    ['split at a start changes nothing', { type: 'split', bar: 8, label: 'breakdown' }, 'intro 0-8, drop 8-24, outro 24-32'],
    ['remove', { type: 'remove', index: 1 }, 'intro 0-24, outro 24-32'],
    ['remove the first', { type: 'remove', index: 0 }, 'drop 0-24, outro 24-32'],
    ['confirm', { type: 'confirm', index: 1 }, 'intro 0-8, drop 8-24, outro 24-32'],
  ])('%s', (_, change, wanted) => expect(shape(edited(changeSections(track, change)))).toBe(wanted));

  test.each<[string, SectionChange, (string | undefined)[]]>([
    ['a moved start decides the sections on both sides', { type: 'move', index: 1, bar: 12 }, ['musicky', 'musicky', undefined]],
    ['a new name decides one section', { type: 'name', index: 2, label: 'breakdown' }, [undefined, undefined, 'musicky']],
    ['a confirmed section', { type: 'confirm', index: 1 }, [undefined, 'musicky', undefined]],
    ['all sections are right', { type: 'confirm' }, ['musicky', 'musicky', 'musicky']],
  ])('who decides: %s', (_, change, by) => expect(edited(changeSections(track, change)).sections.map((s) => s.by)).toEqual(by));

  test('a later correction replaces the earlier one only where it is', () => {
    const [seconds, all] = [(bar: number) => barTime(track.grid, bar), changeSections(track, { type: 'confirm' })];
    const parts = putOver(all, [{ start: seconds(6), end: seconds(10), label: 'buildup' }]);
    expect(shape(edited(parts))).toBe('intro 0-6, buildup 6-10, drop 10-24, outro 24-32');
  });

  test('only the changed starts lose their confidence, and the energy follows the sound', () => {
    const result = edited(changeSections(track, { type: 'move', index: 2, bar: 20 }));
    expect(result.sections.map((s) => s.confidence)).toEqual([80, null, null]);
    expect(result.sections.map((s) => s.energy)).toEqual([4, 10, 5]);
  });
});

describe('beat grid', () => {
  test('sections and loudness stay at their time when bar 1 moves', () => {
    const later = withEdit(track, { grid: changeGrid(track.grid, { beats: 2 }) });
    expect(later.grid.firstDownbeat).toBeCloseTo(1.5);
    expect(later.sections.slice(1).map((s) => barTime(later.grid, s.start))).toEqual([17.5, 49.5]);
    expect(later.bars).toBe(32);
  });

  test.each([
    ['a small move', 5.5, 0.02, 5.52],
    ['a small move before the start of the file', 0.01, -0.02, -0.01],
    ['two beats earlier', 5.5, -1, 4.5],
    ['two beats earlier than the start of the file', 0.5, -1, 1.5],
    ['many bars later', 0.5, 20, 0.5],
  ])('bar 1 stays near the one of the source: %s', (_, first, seconds, wanted) => {
    const source = { ...track, grid: { ...track.grid, firstDownbeat: first } };
    expect(withEdit(source, { grid: changeGrid(source.grid, { seconds }) }).grid.firstDownbeat).toBeCloseTo(wanted);
  });

  test('edited sections stay at their time under a new grid', () => {
    const sections = changeSections(track, { type: 'move', index: 1, bar: 12 });
    const both = withEdit(track, { sections, grid: { source: 'virtualdj', bpm: 60, period: 1, firstDownbeat: 0.5 } });
    expect(shape(both)).toBe('intro 0-6, drop 6-12, outro 12-16');
  });

  test.each([
    ['the same grid', changeGrid(track.grid, { beats: 4 }), { bar1: 0, offset: 0, tempo: 0, apart: 0, same: true }],
    ['bar 1 two beats later', changeGrid(track.grid, { beats: 2 }), { bar1: 2, offset: 0, tempo: 0, apart: 2, same: false }],
    ['bar 1 one beat earlier', changeGrid(track.grid, { beats: 3 }), { bar1: 3, offset: 0, tempo: 0, apart: 1, same: false }],
    ['30 ms later', changeGrid(track.grid, { seconds: 0.03 }), { bar1: 0, offset: 30, tempo: 0, apart: 0.06, same: false }],
    ['a tempo that goes away slowly', changeGrid(track.grid, { bpm: 120.1 }), { bar1: null, tempo: 0.1, apart: 0.1075, same: false }],
    ['a different tempo', changeGrid(track.grid, { bpm: 122 }), { bar1: null, tempo: 2, apart: 2, same: false }],
    ['half the tempo', changeGrid(track.grid, { bpm: 60 }), { bar1: null, tempo: -60, apart: 0, same: false }],
    ['double the tempo', changeGrid({ ...changeGrid(track.grid, { beats: 2 }), confidence: null }, { bpm: 240 }), { bar1: null, tempo: 120, apart: 0, same: false }],
  ])('compare: %s', (_, other, wanted) => {
    const { offset, tempo, apart, ...rest } = compareGrids(track.grid, other, track.duration);
    const { offset: wantedOffset = offset, tempo: wantedTempo, apart: wantedApart, ...wantedRest } = wanted as typeof wanted & { offset?: number };
    expect(rest).toEqual(wantedRest);
    expect(apart).toBeCloseTo(wantedApart, 3);
    expect(offset).toBeCloseTo(wantedOffset, 3);
    expect(tempo).toBeCloseTo(wantedTempo, 6);
  });

  test('the strongest difference comes first, and the same grid is not in the list', () => {
    const others = { half: { bpm: 60 }, same: { beats: 4 }, 'one beat': { beats: 1 }, 'two beats': { beats: 2 }, 'some ms': { seconds: 0.03 } };
    const tracks = Object.entries(others).map(([id, change]) => ({ ...track, id, virtualDjGrid: changeGrid(track.grid, change) }));
    expect(otherGrids([track, ...tracks]).map((other) => other.track.id)).toEqual(['two beats', 'one beat', 'some ms', 'half']);
  });
});

/** The other programs test the same file, so all of them calculate the same result. */
test.each(examples.cases)('the shared example: $name', ({ order, tracks, result }) => {
  const { analysis, seconds } = examples;
  type Said = { grid?: { bpm: number; period: number; first_downbeat: number }; sections?: { start: number; end: number; label: string }[] };
  const gridOf = ({ bpm, period, first_downbeat }: NonNullable<Said['grid']>) => ({ bpm, period, firstDownbeat: first_downbeat });
  const says = Object.fromEntries(Object.entries(tracks as Record<string, Said>).map(([name, { grid, sections }]) => [name, { ...(grid && { grid: { source: 'person', ...gridOf(grid) } }), ...(sections && { sections }) } as TrackEdit]));
  const { musicky, virtualdj, ...others } = says;
  const source = {
    ...track, duration: seconds, bars: analysis.bars, grid: { ...gridOf(analysis.grid), confidence: 90 }, sections: analysis.sections.map((s) => section(s.label as Label, s.start_bar, s.end_bar)),
    others, virtualDjGrid: virtualdj?.grid,
  } as Track;
  const shown = withEdit(source, musicky, order);
  expect({ from: shown.grid.by ?? 'analysis', first_downbeat: shown.grid.firstDownbeat, bars: shown.bars }).toEqual({ ...result.grid, bars: result.bars });
  expect(shown.sections.map((s) => ({ start_bar: s.start, end_bar: s.end, label: s.label, from: s.by ?? 'analysis' }))).toEqual(result.sections);
});
