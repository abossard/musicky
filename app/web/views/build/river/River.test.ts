import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { graphOf } from '../../../../core/graph';
import { ALL, River, RIVER_KEYS, type RiverProps } from './River';

vi.hoisted(() => {
  vi.stubGlobal('addEventListener', () => undefined);
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
});

it('the key list of the flow has the keys for the selected tracks', () => {
  expect(RIVER_KEYS.map((hint) => hint.keys)).toEqual(expect.arrayContaining(['A', 'Delete']));
});

it.each([[[], null], [['a'], '1 selected'], [['a', 'b', 'c'], '3 selected']] as const)('the flow shows how many tracks are selected: %j', (ids, wanted) => {
  const props = { phases: ['peak'], set: [], tracks: new Map(), graph: graphOf([], []), focus: ALL, ways: [], chosen: new Set(ids), wish: [] } as unknown as RiverProps;
  expect(/>([^<>]* selected)</.exec(renderToStaticMarkup(createElement(River, props)))?.[1] ?? null).toBe(wanted);
});
