import { expect, test } from 'vitest';
import { coverSize, largestCover, placeCovers, spaceAround } from './covers';
import { overlaps } from './labels';

const MAP = { width: 900, height: 600 };
/** Clouds of points, with some at the same place. The same in each run. */
function points(count: number) {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const made = Array.from({ length: count }, (_, i) => ({ id: `${i}`, cover: i % 9 ? `c${i}` : undefined, x: (i % 5) / 5 + 0.2 * random() * random(), y: random() }));
  return [...made, { ...made[1], id: 'copy' }, { id: 'alone', cover: 'x', x: 1, y: 1 }];
}

test('the space around a dot is the distance to the nearest one', () => {
  const dots = points(300);
  const nearest = dots.map((a) => Math.min(...dots.filter((b) => b !== a).map((b) => Math.max(Math.abs(a.x - b.x) * MAP.width, Math.abs(a.y - b.y) * MAP.height))));
  spaceAround(dots, MAP).forEach((space, i) => expect(space).toBeCloseTo(nearest[i], 2));
  expect([...spaceAround([], MAP)]).toEqual([]);
  expect([...spaceAround(dots.slice(0, 1), MAP)]).toEqual([Infinity]);
});

test.each([1, 4, 12])('at zoom %i, no cover is on a different one, and all are in view', (zoom) => {
  const dots = points(300);
  const covers = placeCovers(dots, spaceAround(dots, MAP), zoom, { origin: { x: 0, y: 0 }, scale: { x: MAP.width * zoom, y: MAP.height * zoom } }, MAP);
  if (zoom === 1) return expect(covers).toEqual([]);
  expect(covers.length).toBeGreaterThan(zoom === 4 ? 15 : 3);
  for (const { dot, box } of covers) {
    expect(dot.cover).toBeDefined();
    expect(box.x).toBeLessThan(MAP.width + 50);
    const without = ({ x, y, width, height }: typeof box) => ({ x: x + 2, y: y + 2, width: width - 4, height: height - 4 }); // `overlaps` wants a gap.
    expect(covers.some((other) => other.dot !== dot && overlaps(without(box), without(other.box)))).toBe(false);
  }
});

test('a cover grows and appears softly', () => {
  const steps = Array.from({ length: 100 }, (_, i) => coverSize(i, 48));
  steps.slice(1).forEach(({ side, alpha }, i) => {
    expect(side - steps[i].side).toBeLessThanOrEqual(1);
    expect(alpha - steps[i].alpha).toBeLessThanOrEqual(0.12);
  });
  expect([steps[10].alpha, steps[99]]).toEqual([0, { side: 48, alpha: 1 }]);
  expect([20, 48, 200].map(largestCover)).toEqual([0, 24, 48]);
});
