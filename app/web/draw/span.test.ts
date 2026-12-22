import { expect, it } from 'vitest';
import { changeSpan } from './span';

const still = { dx: 0, zoom: 1, at: { x: 250, y: 0 } };

it.each([
  ['a zoom keeps the place under the fingers', { zoom: 2 }, [112.5, 162.5]],
  ['a move to the left shows what comes later', { dx: -100 }, [110, 210]],
  ['fingers that move and zoom keep their place too', { zoom: 2, dx: 50 }, [107.5, 157.5]],
  ['a zoom stops at the smallest length', { zoom: 50 }, [122.5, 132.5]],
  ['a zoom stops at the largest length', { zoom: 0.01 }, [75, 275]],
])('%s', (_, change, wanted) => {
  const [from, to] = changeSpan([100, 200], 1000, { ...still, ...change }, { least: 10, most: 200 });
  expect([from, to].map((value) => Math.round(value * 10) / 10)).toEqual(wanted);
});
