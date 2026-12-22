import { describe, expect, test } from 'vitest';
import { barTime } from './bars';
import { changeBetween, fitInside, voicesIn, type Change } from './change';
import type { Label, Track } from './types';

type Range = [from: number, to: number];

/** A song from its sections. The kick plays in all sections but the breakdowns. */
function song(parts: [Label, bars: number][], { bpm = 125, voice = [] as Range[] } = {}): Track {
  const bars = parts.reduce((sum, [, size]) => sum + size, 0);
  const starts = parts.map((_, i) => parts.slice(0, i).reduce((sum, [, size]) => sum + size, 0));
  const lane = (has: (bar: number) => boolean) => Array.from({ length: bars }, (_, bar) => (has(bar) ? '8' : '1')).join('');
  const sections = parts.map(([label, size], i) => ({ label, start: starts[i], end: starts[i] + size, energy: 5, confidence: null, nominal: false }));
  return {
    bars,
    sections,
    grid: { bpm, period: 60 / bpm, firstDownbeat: 0.2, confidence: null },
    loud: lane((bar) => sections.some((s) => s.label !== 'breakdown' && bar >= s.start && bar < s.end)),
    kick: lane((bar) => sections.some((s) => s.label !== 'breakdown' && bar >= s.start && bar < s.end)),
    vocal: lane((bar) => voice.some(([from, to]) => bar >= from && bar < to)),
  } as Track;
}

const CLUB: [Label, number][] = [['intro', 16], ['drop', 32], ['breakdown', 16], ['drop', 32], ['outro', 16]];
const club = (options?: Parameters<typeof song>[1]) => song(CLUB, options);
const withIntro = (bars: number, options?: Parameters<typeof song>[1]) => song([['intro', bars], ...CLUB.slice(1)], options);

const places = ({ out, in: start, bars }: Change) => [out, start, bars];

describe('Musicky chooses the change', () => {
  test.each<[string, Track, Track, [out: number, start: number, bars: number]]>([
    ['the outro is over the intro, and the drop comes at its end', club(), club(), [96, 0, 16]],
    ['a long intro starts 16 bars before the drop', club(), withIntro(48), [96, 32, 16]],
    ['without an outro, the last phrase goes out', song(CLUB.slice(0, 4)), club(), [80, 0, 16]],
    ['a short intro gets a short change', club(), withIntro(8), [96, 0, 8]],
    ['the second song waits until the voice is silent', club({ voice: [[64, 96]] }), withIntro(16, { voice: [[0, 16]] }), [96, 0, 16]],
    ['the first song goes out before its voice comes again', club({ voice: [[96, 104]] }), club({ voice: [[0, 16]] }), [80, 0, 16]],
    ['double time', club({ bpm: 87 }), withIntro(32, { bpm: 174 }), [96, 0, 16]],
    ['a song that is too short for a phrase', song([['drop', 9]]), club(), [5, 0, 4]],
  ])('%s', (_, from, to, wanted) => expect(places(changeBetween(from, to))).toEqual(wanted));
});

describe('the choice of the person stays', () => {
  const [a, b] = [club(), withIntro(48)];
  test.each<[string, { out?: number; in?: number; bars?: number }, [number, number, number]]>([
    ['all of it', { out: 71, in: 9, bars: 12 }, [71, 9, 12]],
    ['only the place in the first song', { out: 64 }, [64, 32, 16]],
    ['only the place in the second song', { in: 0 }, [96, 0, 16]],
    ['only the length', { bars: 32 }, [64, 16, 32]],
    ['the end of the first song makes it shorter', { out: 104, bars: 16 }, [104, 40, 8]],
  ])('%s', (_, { out, in: start, bars }, wanted) => {
    const at = (track: Track, bar?: number) => (bar == null ? null : barTime(track.grid, bar) + 0.1);
    expect(places(changeBetween(a, b, { out: at(a, out), in: at(b, start), bars }))).toEqual(wanted);
  });
});

test.each<[string, Partial<Change>, Partial<Change>]>([
  ['before the start of both songs', { out: -8, in: -4 }, { out: 0, in: 0 }],
  ['longer than the rest of the first song', { out: 100, bars: 16 }, { out: 100, bars: 12 }],
  ['longer than Musicky can play', { out: 10, bars: 99 }, { bars: 32 }],
  ['shorter than one bar', { bars: 0 }, { bars: 1 }],
])('a change stays inside the songs: %s', (_, moved, wanted) => {
  expect(fitInside(club(), club(), { out: 50, in: 8, bars: 8, fold: 1, ...moved })).toMatchObject(wanted);
});

test('the bars with two voices', () => {
  const change = { out: 90, in: 0, bars: 16, fold: 1 };
  expect(voicesIn(club({ voice: [[92, 100]] }), club({ voice: [[4, 30]] }), change)).toEqual([4, 5, 6, 7, 8, 9]);
  expect(voicesIn({ ...club(), vocal: undefined }, club(), change)).toBeNull();
});
