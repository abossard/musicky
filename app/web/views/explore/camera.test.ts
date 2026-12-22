import { describe, expect, test } from 'vitest';
import { limit, panBy, toMap, toScreen, towards, WHOLE, zoomAt } from './camera';

const size = { width: 900, height: 600 };

describe('zoom', () => {
  test.each([
    ['the middle', { x: 450, y: 300 }, 1.5],
    ['a corner', { x: 80, y: 90 }, 3],
    ['a corner, with a very large step', { x: 860, y: 560 }, 1000],
  ])('the position under the pointer stays: %s', (_, pointer, factor) => {
    const before = toMap(WHOLE, size, pointer);
    const after = toMap(zoomAt(WHOLE, size, pointer, factor), size, pointer);
    expect(after.x).toBeCloseTo(before.x, 6);
    expect(after.y).toBeCloseTo(before.y, 6);
  });

  test('all the way out always shows the full map', () => {
    const inside = panBy(zoomAt(WHOLE, size, { x: 100, y: 100 }, 6), size, -200, 90);
    expect(zoomAt(inside, size, { x: 700, y: 500 }, 1 / 50)).toEqual(WHOLE);
  });
});

test.each([1, 1.5, 4, 40])('the person cannot lose the map at zoom %d', (zoom) => {
  const { x, y } = toScreen(limit({ x: 9, y: -9, zoom }), size, { x: 1, y: 0 });
  expect(x).toBeGreaterThan(size.width / 2 - 1);
  expect(y).toBeLessThan(size.height / 2 + 30);
});

test('a drag moves the map by the same distance as the pointer', () => {
  const near = limit({ x: 0.5, y: 0.5, zoom: 5 });
  const before = toScreen(near, size, { x: 0.5, y: 0.5 });
  const after = toScreen(panBy(near, size, 40, -25), size, { x: 0.5, y: 0.5 });
  expect(after.x - before.x).toBeCloseTo(40);
  expect(after.y - before.y).toBeCloseTo(-25);
});

test('a soft move ends at its goal', () => {
  const goal = { x: 0.2, y: 0.8, zoom: 4 };
  expect(towards(WHOLE, goal, 0).zoom).toBe(1);
  expect(towards(WHOLE, goal, 0.5).zoom).toBeCloseTo(2);
  expect(towards(WHOLE, goal, 1)).toEqual(goal);
});
