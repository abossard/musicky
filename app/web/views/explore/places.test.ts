import { expect, test } from 'vitest';
import { indexPlaces, isInside } from './places';
import { overlaps, placeNames } from './labels';

/** The same positions in each run. */
const points = Array.from({ length: 2000 }, (_, i) => ({ id: i, x: (i * 0.7548776662) % 1, y: (i * 0.569840291) % 1 }));

test.each([
  ['in the middle', { x: 0.5, y: 0.5 }],
  ['at a corner', { x: 0, y: 1 }],
  ['outside the map', { x: 1.01, y: 0.4 }],
])('finds the nearest dot %s', (_, at) => {
  const distance = (p: { x: number; y: number }) => Math.hypot(p.x - at.x, (p.y - at.y) * 2);
  const nearest = points.reduce((best, p) => (distance(p) < distance(best) ? p : best));
  expect(indexPlaces(points).near(at, 0.1, 0.05)?.id).toBe(nearest.id);
});

test('finds no dot when all dots are too far away', () => {
  expect(indexPlaces([{ x: 0.1, y: 0.1 }]).near({ x: 0.5, y: 0.5 }, 0.05, 0.05)).toBeNull();
  expect(indexPlaces([]).near({ x: 0.5, y: 0.5 }, 1, 1)).toBeNull();
});

test('a line around tracks can have any form', () => {
  const horseshoe = [[0, 0], [9, 0], [9, 9], [6, 9], [6, 3], [3, 3], [3, 9], [0, 9]].map(([x, y]) => ({ x, y }));
  expect(isInside(horseshoe, { x: 1, y: 8 })).toBe(true);
  expect(isInside(horseshoe, { x: 8, y: 8 })).toBe(true);
  expect(isInside(horseshoe, { x: 4.5, y: 8 })).toBe(false);
  expect(isInside(horseshoe, { x: 20, y: 1 })).toBe(false);
});

test('names of groups never cover each other or the reserved place', () => {
  const area = { x: 0, y: 50, width: 400, height: 300 };
  const reserved = [{ x: 150, y: 150, width: 100, height: 20 }];
  const names = points.slice(0, 40).map((p) => ({ at: { x: p.x * 400, y: 50 + p.y * 300 }, width: 60 + (p.id % 7) * 15 }));
  const boxes = placeNames(names, 26, area, reserved).filter((box) => box !== null);
  expect(boxes.length).toBeGreaterThan(10);
  for (const [i, box] of boxes.entries()) {
    expect([...reserved, ...boxes.slice(i + 1)].some((other) => overlaps(box, other))).toBe(false);
    expect(box.x >= 0 && box.x + box.width <= 400 && box.y >= 50 && box.y + 26 <= 350).toBe(true);
  }
});
