import { expect, it } from 'vitest';
import { endIn } from './similar';

const RATE = 48_000;
let seed = 5;
const noise = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
/** Two seconds of a low tone with noise, different in each channel. */
const excerpt = [0, 1].map(() => Float32Array.from({ length: 2 * RATE }, (_, i) => Math.sin(i / 90) + 0.3 * noise()));

it.each([
  ['the browser is one MP3 frame ahead', 1.2, 1.2 + 1152 / 44_100],
  ['the browser is a moment behind', 1.2, 1.198],
  ['the excerpt starts a moment before', 0.05, 0.07],
])('finds the exact place of a sound when %s', (_, end, about) => {
  const last = Math.round(end * RATE);
  const piece = Float32Array.from({ length: 2048 }, (_, i) => (excerpt[0][last - 2048 + i] + excerpt[1][last - 2048 + i]) / 2);
  expect(endIn(excerpt, piece, about, RATE)).toBeCloseTo(end, 4);
});
