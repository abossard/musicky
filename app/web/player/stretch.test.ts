import { describe, expect, it } from 'vitest';
import { stretch } from './stretch';

const RATE = 44_100;
const BEAT = RATE / 2;
const BEATS = 16;

const sound = (sample: (i: number) => number) => Float32Array.from({ length: BEAT * BEATS }, (_, i) => sample(i));
const crossings = (wave: Float32Array) => wave.filter((x, i) => i > 0 && wave[i - 1] < 0 && x >= 0).length;

describe.each([0.72, 0.94, 0.985, 1.02, 1.08, 1.35])('speed %f', (rate) => {
  const seconds = (BEAT * BEATS) / rate / RATE;

  it('puts each beat at its exact place, one time only', () => {
    const clicks = sound((i) => (i % BEAT === 0 ? 1 : 0));
    const [out] = stretch([clicks], rate, BEAT, RATE);
    const found = [...out].flatMap((x, i) => (x > 0.5 ? [i] : []));
    expect(found).toHaveLength(BEATS);
    found.forEach((at, n) => expect(Math.abs(at - (n * BEAT) / rate)).toBeLessThanOrEqual(1));
  });

  it('keeps the pitch and the level', () => {
    const [out] = stretch([sound((i) => Math.sin((2 * Math.PI * 220 * i) / RATE))], rate, BEAT, RATE);
    expect(out.length / RATE).toBeCloseTo(seconds, 3);
    expect(crossings(out) / seconds / 220).toBeCloseTo(1, 1);
    expect(Math.hypot(...out.subarray(RATE, RATE + 20_000)) / Math.sqrt(10_000)).toBeCloseTo(1, 1);
  });
});
