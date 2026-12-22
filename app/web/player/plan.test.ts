import { describe, expect, it, test } from 'vitest';
import { barAt, barTime } from '../../core/bars';
import { changeBetween, LONGEST_EXCERPT } from '../../core/change';
import type { Label, Track } from '../../core/types';
import { dropPart, endOf, livePieces, positionIn, SEAM, startOf, transitionParts, type LivePlace, type LiveWay, type Part } from './plan';

function track({ bpm = 120, bars = 100, first = 0.5, sections = [['intro', 0], ['drop', 40]] as [Label, number][] } = {}): Track {
  return {
    duration: 1000,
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
  it.each<[string, Track, Track, Parameters<typeof transitionParts>[2], fold: number, rate: number]>([
    ['Musicky chooses the bars', track({ sections: outroAt(80) }), track({ bpm: 126 }), null, 1, 120 / 126],
    ['the person chooses the bars', track(), track({ bpm: 118 }), { out: 100.5, in: 20.7, bars: 12 }, 1, 120 / 118],
    ['double time', track({ bpm: 98 }), track({ bpm: 196 }), null, 2, 1],
    ['half time', track({ bpm: 140 }), track({ bpm: 72 }), null, 0.5, 70 / 72],
    ['a short first track', track({ bars: 9, sections: [['drop', 0]] }), track(), null, 1, 1],
    ['a long change', track(), track(), { out: 60.5, in: 0.5, bars: 32 }, 1, 1],
  ])('%s: the sound follows the bars of the change', (_, from, to, link, fold, rate) => {
    const change = changeBetween(from, to, link);
    const [a, b] = transitionParts(from, to, link);
    const bar = from.grid.period * 4;
    expect(change.fold).toBe(fold);
    expect(b.rate).toBeCloseTo(rate);
    expect(barOf(a, 0)).toBeCloseTo(change.out - Math.min(8, change.out));
    expect(endOf(a)).toBeCloseTo(b.at + change.bars * bar);
    for (const n of [0, 1, change.bars / 2, change.bars]) {
      expect(barOf(a, b.at + n * bar)).toBeCloseTo(change.out + n);
      expect(barOf(b, b.at + n * bar)).toBeCloseTo(change.in + n * fold);
    }
    expect(endOf(b) - endOf(a)).toBeCloseTo(8 * bar);
    for (const part of [a, b]) expect(part.to - part.from).toBeLessThanOrEqual(LONGEST_EXCERPT);
    expect(a.to).toBeLessThanOrEqual(barTime(from.grid, from.bars) + 1e-9);
    expect([a.bassOut, b.fadeIn]).toEqual([b.bassIn, a.fadeOut]);
  });

  it('keeps the downbeats together when the grid starts before the file', () => {
    const [a, b] = transitionParts(track(), track({ first: -0.02 }), { out: null, in: -0.02 });
    expect(b.from).toBe(0);
    expect(barOf(a, b.at + 2) % 1).toBeCloseTo(barOf(b, b.at + 2) % 1);
  });
});

describe('live: what plays next', () => {
  // The drop starts at bar 40, a bar has 2 seconds at 120 BPM, and the outro starts at bar 81.
  const song = track({ sections: [['intro', 0], ['drop', 40], ['outro', 81]] });
  const at = (bar: number, rate = 1): LivePlace => ({ track: song, bar, at: 10, rate });
  const way = (out: number): LiveWay => ({ into: track({ bpm: 126 }), change: { out, in: 8, bars: 16, fold: 1 } });

  it.each<[string, LivePlace, LiveWay | null, bars: number, nextRate: number]>([
    ['a phrase', at(40), null, 8, 1],
    ['the rest of a phrase', at(45), null, 3, 1],
    ['a phrase of the next section starts at its first bar', at(81), null, 8, 1],
    ['up to the change', at(56), way(60), 4, 1],
    ['the last bars', at(97), null, 3, 1],
    ['the tempo goes back to the own one in small steps', at(48, 1.025), null, 8, 1.015],
    ['a small step is the last one', at(48, 0.995), null, 8, 1],
  ])('%s', (_, place, next, bars, nextRate) => {
    const pieces = livePieces(place, next);
    const [piece, ...rest] = pieces.parts;
    const last = place.bar + bars === song.bars;
    expect(rest).toEqual([]);
    expect(piece.to - piece.from).toBeCloseTo(bars * 2 + SEAM * place.rate);
    // The next piece starts where this one starts to fade, on the same bar.
    if (last) expect(pieces.next).toBeNull();
    else expect(pieces.next).toEqual({ track: song, bar: place.bar + bars, at: expect.closeTo(endOf(piece) - SEAM), rate: expect.closeTo(nextRate) });
  });

  it.each([1, 1.02])('a change at the tempo %d: the bars are together, and the second song goes on alone', (rate) => {
    const { parts: [a, b], next } = livePieces(at(60, rate), way(60));
    for (const n of [0, 5, 15]) {
      const time = a.at + (n * 2) / rate;
      expect(barOf(a, time)).toBeCloseTo(60 + n);
      expect(barOf(b, time)).toBeCloseTo(8 + n);
    }
    // Two ramps at the same time are an error in the browser.
    for (const part of [a, b]) expect(part.fadeIn + part.fadeOut).toBeLessThan(endOf(part) - part.at - 0.001);
    expect(b.rate).toBeCloseTo((120 / 126) * rate);
    expect(next).toEqual({ track: b.track, bar: 24, at: expect.closeTo(a.at + 32 / rate), rate: b.rate });
    expect(barOf(b, next!.at)).toBeCloseTo(24);
  });

  it('at the end there is nothing', () => expect(livePieces(at(100), null)).toEqual({ parts: [], next: null }));
});
