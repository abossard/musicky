import { expect, test } from 'vitest';
import type { Grid } from '../core/types';
import { barsToEnd, completeLevels, loudnessOfBars, type Curve } from './wholeTrack';

/** A bar takes 2 seconds. */
const grid: Grid = { bpm: 120, period: 0.5, firstDownbeat: 1, confidence: 90 };
/** Two values for each second: silence before bar 1, then the bars. */
const curve = (...bars: number[]): Curve => ({ rate: 2, values: [0, 0, ...bars.flatMap((v) => [v, v, v, v])] });
const rounded = (levels: (number | null)[] | undefined) => levels?.map((level) => level && Math.round(level * 100) / 100);

test.each([
  ['to the last sound', curve(1, 1, 0.5, 0, 0), 3],
  ['without the bar that the end of the sound cuts', { rate: 2, values: [...Array(8).fill(1)] }, 1],
  ['not with a sound that nobody hears', curve(1, 1, 0.005), 2],
])('the bars go %s', (_, sound, bars) => expect(barsToEnd(grid, sound)).toBe(bars));

test('bars after the end of an older analysis get the level that their sound has against the known bars', () => {
  // 12 dB are half of the range of the mix, and a third of the range of a stem.
  const loud = loudnessOfBars(curve(0.25, 1, 0.25, 1, 0.0625), grid, 5);
  const vocal = loudnessOfBars(curve(0.25, 1, 1, 0.25, 0), grid, 5);
  const whole = completeLevels({ loud: [0.4, 0.9], vocal: [0.2, 0.533], kick: [1, 1] }, 5, { loud, vocal });
  expect(rounded(whole.loud)).toEqual([0.4, 0.9, 0.4, 0.9, 0]);
  expect(rounded(whole.vocal)).toEqual([0.2, 0.53, 0.53, 0.2, 0]);
  expect(whole.kick).toEqual([1, 1, null, null, null]);
});

test('without any known level, the loud bars have level 1', () => {
  const loud = loudnessOfBars(curve(0.25, 1, 1), grid, 3);
  expect(rounded(completeLevels({ loud: [null, null, null] }, 3, { loud }).loud)).toEqual([0.5, 1, 1]);
});
