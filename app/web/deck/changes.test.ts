import { describe, expect, it } from 'vitest';
import { barTime } from '../../core/bars';
import { changeGrid, orderOf, withEdit, type Part, type SectionChange, type TrackEdit } from '../../core/edits';
import { LABELS, type Label, type Section, type Track } from '../../core/types';
import { copyOf, correctedBy, correctGrid, correctSections, withoutSection, type Corrected, type Sources } from './changes';

const section = (label: Label, start: number, end: number): Section => ({ label, start, end, energy: 5, confidence: 80, nominal: false });
/** 120 BPM: a bar takes 2 seconds. */
const source = {
  id: 'a', duration: 64.5, bars: 32, loud: '5'.repeat(32), grid: { bpm: 120, period: 0.5, firstDownbeat: 0.5, confidence: 97 },
  sections: [section('intro', 0, 8), section('drop', 8, 24), section('outro', 24, 32)],
} as Track;
const part = (label: Label, start: number, end: number): Part => ({ label, start: barTime(source.grid, start), end: barTime(source.grid, end) });
const shape = (t: Track) => t.sections.map((s) => `${s.label} ${s.start}`).join(', ');
const ORIGINAL = shape(source);

const sourcesOf = (edit: TrackEdit | null = {}, from = source, order = orderOf(from)): Sources => ({ source: from, edit: edit ?? {}, order, track: withEdit(from, edit ?? undefined, order) });
const shown = ({ edit, order }: Corrected, from = source) => withEdit(from, edit ?? undefined, order);
/** The edit after these changes, one after the other. */
const after = (changes: SectionChange[], edit: TrackEdit = {}) => changes.reduce<TrackEdit>((e, change) => correctSections(sourcesOf(e), change).edit ?? {}, edit);

describe('Musicky says nothing any more about one section', () => {
  it.each<[string, SectionChange[], number, string]>([
    ['a start that moved to an earlier bar', [{ type: 'move', index: 1, bar: 4 }], 1, ORIGINAL],
    ['a start that moved to a later bar', [{ type: 'move', index: 1, bar: 12 }], 1, ORIGINAL],
    ['the section before a start that moved', [{ type: 'move', index: 1, bar: 12 }], 0, ORIGINAL],
    ['its end moved', [{ type: 'move', index: 2, bar: 20 }], 1, ORIGINAL],
    ['a new name', [{ type: 'name', index: 1, label: 'breakdown' }], 1, ORIGINAL],
    ['a section that the person made', [{ type: 'split', bar: 16, label: 'breakdown' }], 2, ORIGINAL],
    ['a part with the same name', [{ type: 'split', bar: 16, label: 'drop' }], 2, ORIGINAL],
    ['a section that joined it', [{ type: 'remove', index: 1 }], 0, ORIGINAL],
    ['a change of a different section stays', [{ type: 'move', index: 1, bar: 6 }, { type: 'name', index: 2, label: 'breakdown' }], 1, 'intro 0, drop 8, breakdown 24'],
    ['a section between two others', [{ type: 'split', bar: 4, label: 'buildup' }, { type: 'name', index: 3, label: 'breakdown' }], 1, 'intro 0, drop 8, breakdown 24'],
  ])('%s', (_, changes, index, wanted) => {
    expect(shape(shown(withoutSection(sourcesOf(after(changes)), index)))).toBe(wanted);
  });

  it('after many changes, section by section, nothing is left of the corrections', () => {
    let seed = 7;
    const random = (n: number) => (seed = (seed * 16807) % 2147483647) % n;
    for (let round = 0; round < 200; round++) {
      let edit: TrackEdit = {};
      for (let i = 0; i < 5; i++) {
        const [index, bar, label] = [random(withEdit(source, edit).sections.length), 1 + random(30), LABELS[random(5)]];
        edit = after([([{ type: 'move', index, bar }, { type: 'name', index, label }, { type: 'split', bar, label }, { type: 'remove', index }, { type: 'confirm', index }] as const)[random(5)]], edit);
      }
      for (let bar = 0; bar < source.bars; ) {
        const sources = sourcesOf(edit);
        edit = withoutSection(sources, sources.track.sections.findIndex((s) => bar < s.end)).edit ?? {};
        bar = withEdit(source, edit).sections.find((s) => bar < s.end)!.end;
      }
      expect(edit).toEqual({});
    }
  });
});

it('a start that goes back to its bar is a start that the person confirmed', () => {
  const back = after([{ type: 'move', index: 1, bar: 12 }, { type: 'move', index: 1, bar: 8 }]);
  expect([shape(withEdit(source, back)), withEdit(source, back).sections.map((s) => s.by)]).toEqual([ORIGINAL, ['musicky', 'musicky', undefined]]);
  expect(correctGrid(sourcesOf({ grid: changeGrid(source.grid, { beats: 1 }) }), changeGrid(source.grid, { beats: 0 })).edit).toBeNull();
});

describe('a different program', () => {
  const others = { ...source, others: { bossylights: { sections: [part('breakdown', 8, 16)] } } };
  const second = ['bossylights', 'musicky', 'analysis', 'virtualdj'];

  it('a correction in Musicky changes only its part', () => {
    const { edit, order } = correctSections(sourcesOf({}, others), { type: 'name', index: 0, label: 'buildup' });
    expect([edit!.sections!.length, shape(shown({ edit, order }, others))]).toEqual([1, 'buildup 0, breakdown 8, drop 16, outro 24']);
  });

  it('when it counts more, Musicky takes over what the person sees, and then counts first', () => {
    const hidden = { sections: [part('buildup', 8, 24)] };
    const corrected = correctSections(sourcesOf(hidden, others, second), { type: 'move', index: 1, bar: 6 });
    expect(corrected.order).toEqual(['musicky', 'bossylights', 'analysis', 'virtualdj']);
    expect(shape(shown(corrected, others))).toBe('intro 0, breakdown 6, buildup 16, outro 24');
    expect(correctSections(sourcesOf(hidden, source, second), { type: 'confirm', index: 0 }).order).toEqual(second);
  });

  it('a copy goes over the corrections of Musicky, and the rest of them stays', () => {
    const copy = copyOf(sourcesOf({ sections: [part('buildup', 0, 12)] }, others), 'bossylights');
    expect(shape(shown(copy))).toBe('buildup 0, breakdown 8, drop 16, outro 24');
  });
});

it.each<[string, Parameters<typeof changeGrid>[1], string]>([
  ['two beats later', { beats: 2 }, 'intro 0, drop 8, breakdown 9, drop 17, outro 24'],
  ['three times one beat later', { beats: 3 }, 'intro 0, drop 8, breakdown 9, drop 17, outro 24'],
  ['a tempo that is a little faster', { bpm: 120.2 }, 'intro 0, drop 8, breakdown 9, drop 17, outro 24'],
  ['half the tempo', { bpm: 60 }, 'intro 0, drop 4, breakdown 5, drop 9, outro 12'],
])('the borders of a correction keep their bars when the person corrects the beat grid: %s', (_, change, wanted) => {
  const steps = 'beats' in change ? Array.from({ length: change.beats }, () => ({ beats: 1 })) : [change];
  const sources = steps.reduce<Sources>((now, step) => sourcesOf(correctGrid(now, changeGrid(now.track.grid, step)).edit), sourcesOf({ sections: [part('breakdown', 9, 17)] }));
  expect(shape(sources.track)).toBe(wanted);
});

it.each<[string, Parameters<typeof correctedBy>[0], string, number]>([
  ['a start', { is: 'border', section: 1, bar: 11 }, 'intro 0, drop 11, outro 24', 0.5],
  ['the beats', { is: 'beats', seconds: -0.02 }, ORIGINAL, 0.48],
  ['the playhead', { is: 'playhead', at: 3 }, ORIGINAL, 0.5],
])('the drop of %s', (_, held, sections, firstDownbeat) => {
  const track = shown(correctedBy(held, sourcesOf()));
  expect(shape(track)).toBe(sections);
  expect(track.grid.firstDownbeat).toBeCloseTo(firstDownbeat);
});
