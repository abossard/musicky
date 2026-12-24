import { expect, test, vi } from 'vitest';
import type { State } from './store';

// The store reads the address and the saved step when it starts.
vi.hoisted(() => Object.assign(globalThis, { location: { hash: '' }, localStorage: { getItem: () => null, setItem: () => undefined } }));
const { STAGES } = await import('./Stages');

test.each([
  ['each track of the set', [{}, {}], '2 in set'],
  ['not a track of the crate', [{}, { aside: true }], '1 in set'],
])('the Build step counts %s', (_, set, wanted) => {
  expect(STAGES.build.status({ session: { state: { set } } } as unknown as State)).toBe(wanted);
});
