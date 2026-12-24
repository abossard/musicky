import { describe, expect, test } from 'vitest';
import { energyPlaces } from './energy';
import { graphOf, newLink, type Link } from './graph';
import { findRoute, lengthOf, timesOf, type RouteWish } from './route';
import type { Track } from './types';

const BAR = 1.92;
/** 150 bars of 125 BPM: an intro of 16 bars, and an outro of 16 bars at bar 134. The change is there, so the song has the floor for about 4 minutes. */
const track = (id: string, change: Partial<Track> = {}): Track =>
  ({
    id, artist: id, title: `Song ${id}`, key: '8A', energy: 6, duration: 288, missing: false, x: 0.5, y: 0.5, bars: 150, loud: '8'.repeat(150),
    grid: { bpm: 125, period: BAR / 4, firstDownbeat: 0, confidence: 90 },
    sections: [['intro', 0, 16], ['drop', 16, 134], ['outro', 134, 150]].map(([label, start, end]) => ({ label, start, end, energy: 5, confidence: null, nominal: false })),
    ...change,
  }) as Track;
const link = (from: string, to: string, rating: Link['rating'] = 2): Link => ({ ...newLink(from, to), rating });
const ids = (tracks: Track[]) => tracks.map((t) => t.id).join('');
const minutes = (n: number) => n * 60;
const LINE = [2, 5, 8];

const pool = [track('A', { energy: 4 }), track('B', { energy: 6 }), track('C', { energy: 8, key: '2B' }), track('D', { energy: 6 }), track('E', { energy: 6, key: '9A' })];
const graph = graphOf([link('A', 'C'), link('C', 'D', 3), link('A', 'B', 1), link('B', 'gone')], pool.map((t) => t.id));

test('when each song plays: both songs play during the change, and the second one goes on after it', () => {
  const [a, b] = pool;
  const [first, second, ...rest] = timesOf([a, b], graph);
  expect(rest).toEqual([]);
  expect([first.from, first.to, second.from, second.to]).toEqual([0, 150, 0, 150]);
  expect(first).toMatchObject({ start: 0, end: 150 * BAR, change: { out: 134, in: 0, bars: 16 } });
  expect(second).toMatchObject({ start: 134 * BAR, change: null });
  expect(lengthOf([first, second])).toBeCloseTo(284 * BAR);
  expect(lengthOf([])).toBe(0);
});

test('a song has some bars alone, also when the change of the person comes before that', () => {
  const early = graphOf([{ ...link('A', 'B'), in: 100 * BAR, bars: 8 }, { ...link('B', 'C'), out: 60 * BAR }], pool.map((t) => t.id));
  const [, b] = timesOf(pool.slice(0, 3), early);
  expect(b.from).toBe(100);
  expect(b.change!.out).toBeGreaterThanOrEqual(116);
});

describe('findRoute', () => {
  test.each<[string, Partial<RouteWish>, string]>([
    ['only along links', { start: 'A', length: minutes(14), onlyLinks: true }, 'ACD'],
    ['a route ends where the links end', { start: 'B', length: minutes(14), onlyLinks: true }, 'B'],
    ['one song when the time is short', { start: 'A', length: minutes(3) }, 'A'],
  ])('%s', (_, wish, wanted) => expect(ids(findRoute(pool, graph, { length: 0, energy: LINE, ...wish }))).toBe(wanted));

  const many = Array.from({ length: 60 }, (_, i) => track(`T${i}`, { energy: 6 + (i % 2), power: (i % 20) - 10, key: `${1 + (i % 12)}A` }));
  const none = graphOf([], []);
  const places = energyPlaces(many);
  const placesOf = (route: Track[]) => route.map((t) => places.get(t.id)!);
  const mean = (values: number[]) => values.reduce((sum, x) => sum + x, 0) / values.length;

  test.each([60, 180])('a small library is on the route with all its songs when the person wants %i minutes', (wanted) => {
    expect(findRoute(pool, none, { length: minutes(wanted), energy: LINE }).map((t) => t.id).sort()).toEqual(['A', 'B', 'C', 'D', 'E']);
  });

  test('the length is right, and no track comes two times, also not as a copy of its file', () => {
    const files = many.flatMap((t) => [{ ...t, sound: t.id }, { ...t, sound: t.id, id: `${t.id} copy` }]);
    const route = findRoute(files, none, { length: minutes(60), energy: LINE });
    expect(new Set(route.map((t) => t.sound)).size).toBe(route.length);
    expect(Math.abs(lengthOf(timesOf(route, none)) - minutes(60))).toBeLessThan(minutes(2.5));
  });

  test.each([
    ['rises', [1, 5, 10], [2.5, 8.5]],
    ['falls', [10, 5, 1], [8.5, 2.5]],
  ])('the line %s, and the songs follow it, also when the tags are only 6 and 7', (_, energy, [first, last]) => {
    const found = placesOf(findRoute(many, none, { length: minutes(60), energy }));
    const third = Math.floor(found.length / 3);
    expect(Math.abs(mean(found.slice(0, third)) - first)).toBeLessThan(2);
    expect(Math.abs(mean(found.slice(-third)) - last)).toBeLessThan(2);
  });

  test('the phases go forward, and the route is in all of them', () => {
    const phaseOf = new Map(many.map((t, i) => [t.id, (i * 7) % 5]));
    const phases = findRoute(many, none, { length: minutes(60), energy: LINE, phaseOf }).map((t) => phaseOf.get(t.id)!);
    expect(phases).toEqual(phases.toSorted());
    expect(new Set(phases).size).toBe(5);
  });

  test('a link goes before a song that only fits', () => {
    const linked = graphOf(many.slice(1).map((t, i) => link(many[i].id, t.id)), many.map((t) => t.id));
    const route = findRoute(many, linked, { length: minutes(30), energy: [5, 5] });
    expect(route.slice(1).every((t, i) => linked.link(route[i].id, t.id))).toBe(true);
  });

  test.each([['many songs', many, 60, 5], ['few songs', pool, 14, 5], ['no other way', pool.slice(0, 1), 5, 1]])('each new route is different from the ones before: %s', (_, songs, length, wanted) => {
    const not: string[][] = [];
    for (let i = 0; i < 5; i++) not.push(findRoute(songs, none, { length: minutes(length), energy: LINE, not }).map((t) => t.id));
    expect(new Set(not.map(String)).size).toBe(wanted);
  });

  test('with few songs that fit, the route is long and not good', () => {
    const far = Array.from({ length: 6 }, (_, i) => track(`T${i}`, { key: `${1 + 2 * i}A`, grid: { bpm: 90 + 9 * i, period: 60 / (90 + 9 * i), firstDownbeat: 0, confidence: 90 } }));
    expect(findRoute(far, none, { length: minutes(60), energy: LINE })).toHaveLength(6);
  });

  test('a file that is not there is not on the route, and without songs there is no route', () => {
    expect(findRoute([track('A', { missing: true })], none, { length: minutes(10), energy: LINE })).toEqual([]);
  });
});
