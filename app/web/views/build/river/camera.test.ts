import { expect, it } from 'vitest';
import { fullView, pushAtEdge } from './camera';
import type { Layout } from './layout';

const layout = { length: 1000, height: 400 } as Layout;
const size = { width: 800, height: 600 };

it.each([
  ['a full wide view has all songs and stays', false, true, false],
  ['a wide view that the person moved goes on', false, false, true],
  ['a full view on a phone is longer than the screen and goes on', true, true, true],
])('with something in the hand near the edge, %s', (_, upright, isFull, moves) => {
  const camera = fullView(layout, size, upright);
  const next = pushAtEdge(camera, layout, size, { x: size.width - 6, y: size.height - 6 }, 16, isFull);
  expect(next.x !== camera.x || next.y !== camera.y).toBe(moves);
});
