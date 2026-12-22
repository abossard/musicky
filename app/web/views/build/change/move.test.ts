import { describe, expect, test } from 'vitest';
import type { Change } from '../../../../core/change';
import type { Track } from '../../../../core/types';
import { inFirstSong, moved, PHRASE, placesOf } from './move';

const track = (id: string, bpm = 120, bars = 100): Track => ({ id, bars, grid: { bpm, period: 60 / bpm, firstDownbeat: 1, confidence: null } }) as Track;
const [a, b, double] = [track('a'), track('b'), track('b', 240, 200)];
const change: Change = { out: 80, in: 16, bars: 16, fold: 1 };

describe('a drag of the change', () => {
  test.each<[string, Parameters<typeof moved>[3], number, number, Partial<Change>]>([
    ['the first song to the right: it goes out earlier', 'from', 4, PHRASE, { out: 76 }],
    ['the second song to the left: it starts later', 'to', -7, PHRASE, { in: 24 }],
    ['with Shift, one bar', 'to', -1.4, 1, { in: 17 }],
    ['a small move is nothing', 'to', 1.9, PHRASE, {}],
    ['the end', 'end', -8, PHRASE, { bars: 8 }],
    ['the end stops at the end of the first song', 'end', 12, PHRASE, { bars: 20 }],
    ['the end stops after one bar', 'end', -40, PHRASE, { bars: 1 }],
    ['the start, and the end stays', 'start', 4, PHRASE, { out: 84, in: 20, bars: 12 }],
    ['the start to the left: the change is longer', 'start', -8, PHRASE, { out: 72, in: 8, bars: 24 }],
    ['the start stops at the first bar of the second song', 'start', -28, PHRASE, { out: 64, in: 0, bars: 32 }],
    ['the first song stops at its start', 'from', 100, PHRASE, { out: 0 }],
  ])('%s', (_, part, by, step, wanted) => expect(moved(a, b, change, part, by, step)).toEqual({ ...change, ...wanted }));

  test('with double time, the second song moves two bars for each bar', () => {
    expect(moved(a, double, { ...change, fold: 2 }, 'to', -4, PHRASE)).toMatchObject({ in: 24, bars: 16 });
  });
});

test('the link keeps seconds', () => expect(placesOf(a, b, change)).toEqual({ out: 161, in: 33, bars: 16 }));

test.each([
  ['the first song sounds', 'a', 150, 150],
  ['the second song sounds', 'b', 35, 163],
])('the place of the sound in the first song: %s', (_, id, seconds, wanted) => expect(inFirstSong(a, b, change, id, seconds)).toBeCloseTo(wanted));
