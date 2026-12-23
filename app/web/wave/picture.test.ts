import { expect, test } from 'vitest';
import { changeSections, putOver, withEdit, type Part, type SectionChange } from '../../core/edits';
import type { Label, Track } from '../../core/types';
import { differenceOf } from './compare';
import { LEVELS, pyramidOf, readCurve, WIDTH, type Curve } from './curve';
import { phrasesOfBars, phrasesOfCurve } from './phrases';
import { moveSpan, scaleOf, secondsAt, xOf } from './scale';

const RATE = 100;
/** One beat is half a second, so one bar is 2 seconds. */
const grid = { bpm: 120, period: 0.5, firstDownbeat: 0, confidence: 90 };
const parts = (...list: [Label, number][]) => list.map(([label, start], i) => ({ label, start, end: list[i + 1]?.[1] ?? 32, energy: 5, confidence: 80, nominal: false }));
const track = { id: 'a', grid, bars: 32, duration: 64, loud: '5'.repeat(32), sections: parts(['intro', 0], ['buildup', 8], ['drop', 16], ['outro', 24]) } as unknown as Track;

/** A curve with these levels of the voice: [seconds, level]. */
function curveOf(voice: [number, number][]): Curve {
  const vocal = Uint8Array.from(voice.flatMap(([seconds, level]) => Array<number>(Math.round(seconds * RATE)).fill(level)));
  const empty = new Uint8Array(vocal.length);
  const stems = { vocal, instruments: empty, bass: empty, kick: empty, hihat: empty };
  return { rate: RATE, frames: vocal.length, peak: stems, body: stems };
}

test.each<[string, [number, number][], [number, number][]]>([
  ['two phrases with a long pause', [[4, 0], [8, 200], [4, 0], [4, 200]], [[4, 12], [16, 20]]],
  ['a breath is not a pause', [[4, 200], [0.8, 0], [4, 200]], [[0, 8.8]]],
  ['quiet rests of other sounds are not singing', [[4, 20], [8, 200], [6, 20]], [[4, 12]]],
  ['a quiet end belongs to the phrase', [[2, 0], [4, 200], [2, 40], [4, 0]], [[2, 8]]],
  ['a stem with rests only has no voice', [[4, 10], [4, 6]], []],
  ['a short noise is no phrase', [[4, 0], [0.3, 200], [9, 0], [8, 200]], [[13.3, 21.3]]],
  ['no sound', [], []],
])('voice phrases: %s', (_, voice, phrases) => {
  const found = phrasesOfCurve(curveOf(voice), grid);
  expect(found.length).toBe(phrases.length);
  found.forEach(({ start, end }, i) => {
    expect(Math.abs(start - phrases[i][0])).toBeLessThan(0.5);
    expect(Math.abs(end - phrases[i][1])).toBeLessThan(0.2);
  });
});

test.each([
  ['0066600770', 0, [[4, 10], [14, 18]]],
  ['0066600770', 7, [[7, 10], [14, 18]]],
  ['0044400', 0, []],
  [undefined, 0, []],
])('voice phrases of the bars %s after second %s', (vocal, from, phrases) => {
  expect(phrasesOfBars({ vocal, grid }, from).map(({ start, end }) => [start, end])).toEqual(phrases);
});

test('each level of the pyramid keeps the loudest value and the mean, also with an odd number of values', () => {
  const curve = curveOf([[0.05, 30], [0.01, 200], [4.99, 40]]);
  const sings = new Uint8Array(curve.frames).fill(255, 0, 3);
  const { data, offsets, counts, rows } = pyramidOf(curve, sings);
  const layer = WIDTH * rows * 4;
  const value = (level: number, i: number, first: number) => data[first + (offsets[level] + i) * 4];
  expect(counts.slice(0, 4)).toEqual([505, 253, 127, 64]);
  expect(offsets[LEVELS - 1] + counts[LEVELS - 1]).toBeLessThanOrEqual(WIDTH * rows);
  for (let level = 0; level < LEVELS; level++) {
    expect(value(level, 5 >> level, 0)).toBe(200);
    expect(value(level, 0, layer * 2 + 2)).toBe(255);
    expect(value(level, counts[level] - 1, 0)).toBe(counts[level] === 1 ? 200 : 40);
  }
  expect(value(1, 2, layer)).toBe(Math.floor(Math.sqrt((30 ** 2 + 200 ** 2) / 2)));
});

/** A file as the Python side writes it: each curve is one value, the number of the curve. */
function fileOf(kind: string, version: number, frames: number, size = 16 + frames * 10): ArrayBuffer {
  const bytes = new Uint8Array(size);
  bytes.set([...kind].map((c) => c.charCodeAt(0)).concat(version));
  const head = new DataView(bytes.buffer);
  head.setFloat32(4, 150, true);
  head.setUint32(8, frames, true);
  for (let i = 0; i < size - 16; i++) bytes[16 + i] = Math.floor(i / frames);
  return bytes.buffer;
}

test('a curve comes from its file, and a file that is not complete or has another version is no curve', () => {
  const { rate, frames, peak, body } = readCurve(fileOf('MWV', 1, 7))!;
  expect([rate, frames]).toEqual([150, 7]);
  expect((['vocal', 'instruments', 'bass', 'kick', 'hihat'] as const).flatMap((stem) => [peak[stem][6], body[stem][0]])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  for (const wrong of [fileOf('MWV', 2, 7), fileOf('ABC', 1, 7), fileOf('MWV', 1, 7, 50), new ArrayBuffer(3)]) expect(readCurve(wrong)).toBeNull();
});

const box = { x: 50, y: 0, width: 1000, height: 100 };
const still = { dx: 0, dy: 0, zoom: 1, at: { x: 50, y: 0 } };

test.each<[string, [number, number], object, [number, number]]>([
  ['move', [100, 200], { dx: -100 }, [110, 210]],
  ['zoom around the fingers', [100, 200], { zoom: 2, at: { x: 550, y: 0 } }, [125, 175]],
  ['the start comes to the place of the playhead, and not more', [0, 30], { dx: 5000 }, [-9, 21]],
  ['the end too', [270, 300], { dx: -5000 }, [288, 318]],
  ['the full track has no space around it', [0, 100], { zoom: 0.1 }, [0, 300]],
  ['the nearest view', [100, 102], { zoom: 100, at: { x: 50, y: 0 } }, [100, 101.5625]],
])('a gesture changes the view: %s', (_, span, change, [from, to]) => {
  const next = moveSpan(span, box, { ...still, ...change }, 300);
  expect(next[0]).toBeCloseTo(from);
  expect(next[1]).toBeCloseTo(to);
});

test.each([1, 1.5, 2, 3])('with %s pixels for each CSS pixel, the left side is on a pixel, and a place is the same place again', (ratio) => {
  const scale = scaleOf(box, [12.345678, 45.6789], ratio);
  const column = scale.from * scale.pps * ratio;
  expect(column).toBeCloseTo(Math.round(column), 6);
  expect(secondsAt(scale, xOf(scale, 30))).toBeCloseTo(30);
  expect(Math.abs(xOf(scale, 12.345678) - box.x)).toBeLessThanOrEqual(0.5 / ratio + 1e-6);
});

const edited = (...changes: SectionChange[]) => withEdit(track, { sections: changes.reduce<Part[]>((parts, change) => putOver(parts, changeSections(withEdit(track, { sections: parts }), change)), []) });
const same = [null, null, null, null];

test.each<[string, Track, ReturnType<typeof differenceOf>['sections'], number[]]>([
  ['no change', edited({ type: 'move', index: 1, bar: 8 }), same, []],
  ['a start moved', edited({ type: 'move', index: 2, bar: 12 }), [null, null, { start: 16, label: null }, null], []],
  ['a new name', edited({ type: 'name', index: 1, label: 'breakdown' }), [null, { start: 8, label: 'buildup' }, null, null], []],
  ['a new section', edited({ type: 'split', bar: 20, label: 'breakdown' }), [null, null, null, { start: null, label: null }, null], []],
  ['a section is gone', edited({ type: 'remove', index: 1 }), [null, null, null], [8]],
  ['a move and a new section with the same name', edited({ type: 'move', index: 2, bar: 18 }, { type: 'split', bar: 22, label: 'drop' }), [null, null, { start: 16, label: null }, { start: null, label: null }, null], []],
  ['another beat grid moves all bars, but no section', withEdit(track, { grid: { source: 'virtualdj', bpm: 120, period: 0.5, firstDownbeat: 4 } }), same, []],
])('against the source: %s', (_, now, sections, gone) => {
  expect(differenceOf(now, track)).toMatchObject({ sections, gone });
});
