import { describe, expect, it } from 'vitest';
import { changeGrid, changeSections, withEdit, type SectionChange, type TrackEdit } from '../../core/edits';
import { LABELS, type Label, type Section, type Track } from '../../core/types';
import { editAfter, editGrid, editSections, originalSection } from './changes';

const section = (label: Label, start: number, end: number): Section => ({ label, start, end, energy: 5, confidence: 80, nominal: false });
/** 120 BPM: a bar takes 2 seconds. */
const source = {
  id: 'a', duration: 64.5, bars: 32, loud: '5'.repeat(32), grid: { bpm: 120, period: 0.5, firstDownbeat: 0.5, confidence: 97 },
  sections: [section('intro', 0, 8), section('drop', 8, 24), section('outro', 24, 32)],
} as Track;
const shape = (t: Track) => t.sections.map((s) => `${s.label} ${s.start}`).join(', ');
const ORIGINAL = shape(source);

/** The edit after these changes, one after the other. */
const after = (changes: SectionChange[], edit: TrackEdit = {}) =>
  changes.reduce<TrackEdit>((e, change) => editSections(source, e, changeSections(withEdit(source, e), change)) ?? {}, edit);

describe('one section is as in the source again', () => {
  it.each<[string, SectionChange[], number, string]>([
    ['a start that moved to an earlier bar', [{ type: 'move', index: 1, bar: 4 }], 1, ORIGINAL],
    ['a start that moved to a later bar', [{ type: 'move', index: 1, bar: 12 }], 1, ORIGINAL],
    ['its end moved', [{ type: 'move', index: 2, bar: 20 }], 1, ORIGINAL],
    ['a new name', [{ type: 'name', index: 1, label: 'breakdown' }], 1, ORIGINAL],
    ['a section that the person made', [{ type: 'split', bar: 16, label: 'breakdown' }], 2, ORIGINAL],
    ['a part with the same name', [{ type: 'split', bar: 16, label: 'drop' }], 2, ORIGINAL],
    ['a section that joined it', [{ type: 'remove', index: 1 }], 0, ORIGINAL],
    ['a change of a different section stays', [{ type: 'move', index: 1, bar: 6 }, { type: 'name', index: 2, label: 'breakdown' }], 1, 'intro 0, drop 8, breakdown 24'],
    ['a section between two others', [{ type: 'split', bar: 4, label: 'buildup' }, { type: 'name', index: 3, label: 'breakdown' }], 1, 'intro 0, drop 8, breakdown 24'],
  ])('%s', (_, changes, index, wanted) => {
    const edit = after(changes);
    const track = withEdit(source, edit);
    expect(shape(withEdit(source, editSections(source, edit, originalSection(track, source, index)) ?? undefined))).toBe(wanted);
  });

  it('after many changes, section by section, nothing is left of the edit', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let round = 0; round < 200; round++) {
      let edit: TrackEdit = {};
      for (let i = 0; i < 5; i++) {
        const [index, bar, label] = [random(withEdit(source, edit).sections.length), 1 + random(30), LABELS[random(5)]];
        edit = after([([{ type: 'move', index, bar }, { type: 'name', index, label }, { type: 'split', bar, label }, { type: 'remove', index }] as const)[random(4)]], edit);
      }
      for (let bar = 0; bar < source.bars; ) {
        const track = withEdit(source, edit);
        const index = track.sections.findIndex((s) => bar < s.end);
        edit = editSections(source, edit, originalSection(track, source, index)) ?? {};
        bar = withEdit(source, edit).sections.find((s) => bar < s.end)!.end;
      }
      expect(edit).toEqual({});
    }
  });
});

it('a change that goes back to the original leaves no edit', () => {
  const later = after([{ type: 'move', index: 1, bar: 12 }]);
  expect(editSections(source, later, changeSections(withEdit(source, later), { type: 'move', index: 1, bar: 8 }))).toBeNull();
  expect(editGrid(source, {}, changeGrid({ ...changeGrid(source.grid, { beats: 1 }), confidence: null }, { beats: -1 }))).toBeNull();
});

it.each<[string, Parameters<typeof editAfter>[0], string, number]>([
  ['a start', { is: 'border', section: 1, bar: 11 }, 'intro 0, drop 11, outro 24', 0.5],
  ['the beats', { is: 'beats', seconds: -0.02 }, ORIGINAL, 0.48],
  ['the playhead', { is: 'playhead', at: 3 }, ORIGINAL, 0.5],
])('the drop of %s', (_, held, sections, firstDownbeat) => {
  const track = withEdit(source, editAfter(held, source, source, {}) ?? undefined);
  expect(shape(track)).toBe(sections);
  expect(track.grid.firstDownbeat).toBeCloseTo(firstDownbeat);
});
