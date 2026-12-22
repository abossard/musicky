import { describe, expect, it, test } from 'vitest';
import { barAt, barTime } from '../../core/bars';
import type { Label, Track } from '../../core/types';
import { dropPart, endOf, positionIn, startOf, transitionParts, type Part } from './plan';

function track({ bpm = 120, bars = 100, first = 0.5, sections = [['intro', 0], ['drop', 40]] as [Label, number][] } = {}): Track {
  return {
    grid: { bpm, period: 60 / bpm, firstDownbeat: first, confidence: null },
    bars,
    sections: sections.map(([label, start], i) => ({ label, start, end: sections[i + 1]?.[1] ?? bars, energy: 5, confidence: null, nominal: false })),
  } as Track;
}

const barOf = (part: Part, time: number) => barAt(part.track.grid, positionIn(part, time));
const outroAt = (start: number): [Label, number][] => [['drop', 40], ['outro', start]];

test.each([
  ['4 bars before the drop', {}, 0.5 + 36 * 2],
  ['the first bar when the drop is early', { sections: [['drop', 2]] as [Label, number][] }, 0.5],
  ['never before the file', { first: -0.02, sections: [['drop', 0]] as [Label, number][] }, 0],
])('a preview starts at %s', (_, options, seconds) => expect(startOf(track(options))).toBeCloseTo(seconds));

describe('drops one after the other', () => {
  it.each([
    ['the same tempo', { bpm: 124 }, { bpm: 124 }, 8],
    ['a faster track', { bpm: 124 }, { bpm: 128 }, 8],
    ['half time', { bpm: 150 }, { bpm: 75 }, 8],
    ['a drop near the end of the track', { sections: [['drop', 95]] as [Label, number][] }, {}, 5],
  ])('%s: the next drop falls on the end of the phrase', (_, a, b, phrase) => {
    const first = dropPart(track(a), null);
    const second = dropPart(track(b), first);
    expect(barOf(first, endOf(first)) - first.track.sections.find((s) => s.label === 'drop')!.start).toBeCloseTo(phrase);
    expect(barOf(second, endOf(first))).toBeCloseTo(40);
    expect(second.at).toBeCloseTo(endOf(first) - first.fadeOut);
    expect(second.fadeIn).toBeCloseTo(first.fadeOut);
  });

  it('starts at the beginning of the file when the drop is there', () => {
    const early = dropPart(track({ first: 0.3, sections: [['drop', 0]] }), null);
    expect([early.from, early.at]).toEqual([0, 0]);
  });
});

describe('transition', () => {
  it.each([
    ['mixes into the outro', track({ sections: outroAt(80) }), track({ bpm: 126 }), { mix: 80, overlap: 16, fold: 1, rate: 120 / 126 }],
    ['mixes at the end without an outro', track(), track({ bpm: 118 }), { mix: 84, overlap: 16, fold: 1, rate: 120 / 118 }],
    ['starts before an outro that is too short', track({ sections: outroAt(92) }), track(), { mix: 84, overlap: 16, fold: 1, rate: 1 }],
    ['goes to double time', track({ bpm: 98 }), track({ bpm: 196 }), { mix: 84, overlap: 16, fold: 2, rate: 1 }],
    ['goes to half time', track({ bpm: 140 }), track({ bpm: 72 }), { mix: 84, overlap: 16, fold: 0.5, rate: 70 / 72 }],
    ['has a slow track', track({ bpm: 88 }), track({ bpm: 90 }), { mix: 92, overlap: 8, fold: 1, rate: 88 / 90 }],
    ['has a short first track', track({ bars: 18, sections: [['drop', 0]] }), track(), { mix: 10, overlap: 8, fold: 1, rate: 1 }],
    ['has a short second track', track(), track({ bars: 20, sections: [['drop', 0]] }), { mix: 92, overlap: 8, fold: 1, rate: 1 }],
  ])('%s', (_, from, to, { mix, overlap, fold, rate }) => {
    const [a, b] = transitionParts(from, to);
    const bar = from.grid.period * 4;
    expect(b.rate).toBeCloseTo(rate);
    expect(barOf(a, b.at)).toBeCloseTo(mix);
    expect(barOf(a, 0)).toBeCloseTo(mix - Math.min(8, mix));
    expect(endOf(a)).toBeCloseTo(b.at + overlap * bar);
    for (const n of [0, 1, overlap / 2, overlap]) {
      expect(barOf(a, b.at + n * bar)).toBeCloseTo(mix + n);
      expect(barOf(b, b.at + n * bar)).toBeCloseTo(n * fold);
    }
    expect(endOf(b) - endOf(a)).toBeCloseTo(8 * bar);
    for (const part of [a, b]) expect(part.to - part.from).toBeLessThanOrEqual(60);
    expect(a.to).toBeLessThanOrEqual(barTime(from.grid, from.bars) + 1e-9);
    expect([a.bassOut, b.fadeIn]).toEqual([b.bassIn, a.fadeOut]);
  });

  it('keeps the downbeats together when the grid starts before the file', () => {
    const [a, b] = transitionParts(track(), track({ first: -0.02 }));
    expect(b.from).toBe(0);
    expect(barOf(a, b.at + 2) % 1).toBeCloseTo(barOf(b, b.at + 2) % 1);
  });
});
