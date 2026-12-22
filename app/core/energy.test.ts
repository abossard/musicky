import { expect, test } from 'vitest';
import { energyPlaces, goalAt, strengthOf } from './energy';
import type { Track } from './types';

const track = (id: string, energy: number | null, power?: number) => ({ id, energy, power }) as Track;

test.each<[string, number | null, number | undefined, number]>([
  ['the tag and the sound say the same', 7, 0, 7],
  ['the sound is stronger than the tag', 6, 6, 7.5],
  ['no tag', null, -3, 6],
  ['no measured sound', 8, undefined, 8],
  ['nothing is known', null, undefined, 6],
  ['a very quiet song', null, -60, 1],
])('strength: %s', (_, energy, power, strength) => expect(strengthOf({ energy, power })).toBe(strength));

test.each<[string, Track[], Record<string, number>]>([
  ['the same tag: the sound makes the order', [track('b', 7, 2), track('a', 7, -4), track('c', 7, 5), track('d', 7, 8)], { a: 1, b: 4, c: 7, d: 10 }],
  ['the same strength: the same place in the middle', [track('a', 5), track('b', 7), track('c', 7), track('d', 9)], { a: 1, b: 5.5, c: 5.5, d: 10 }],
  ['one song', [track('a', 9)], { a: 5.5 }],
  ['no songs', [], {}],
])('places: %s', (_, tracks, places) => expect(Object.fromEntries(energyPlaces(tracks))).toEqual(places));

test.each([
  [[4, 8], 0, 4],
  [[4, 8], 0.25, 5],
  [[4, 8, 6], 0.75, 7],
  [[4, 8, 6], 1.4, 6],
  [[5], 0.5, 5],
])('on the line %j at %d the goal is %d', (line, part, goal) => expect(goalAt(line, part)).toBeCloseTo(goal));
