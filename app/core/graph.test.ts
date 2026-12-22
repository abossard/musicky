import { describe, expect, test } from 'vitest';
import { deadEnds, findRoute, graphOf, linkId, newLink, waysOn, type Link } from './graph';
import type { Track } from './types';

const track = (id: string, change: Partial<Track> & { bpm?: number } = {}): Track =>
  ({ id, artist: id, title: `Song ${id}`, key: '8A', energy: 6, duration: 300, missing: false, x: 0.5, y: 0.5, bars: 150, sections: [], loud: '', grid: { bpm: change.bpm ?? 124, period: 0.48, firstDownbeat: 0, confidence: 90 }, ...change }) as Track;
const link = (from: string, to: string, rating: Link['rating'] = 2): Link => ({ ...newLink(from, to), rating });
const ids = (tracks: Track[]) => tracks.map((t) => t.id).join('');

const pool = [track('A', { energy: 4 }), track('B', { energy: 6 }), track('C', { energy: 8, key: '2B' }), track('D', { energy: 6 }), track('E', { energy: 6, key: '9A' })];
const graph = graphOf([link('A', 'C'), link('C', 'D', 3), link('A', 'B', 1), link('B', 'gone')], pool.map((t) => t.id));

test('the graph knows only links between known tracks', () => {
  expect(graph.links.map((l) => linkId(l.from, l.to))).toEqual(['A>C', 'C>D', 'A>B']);
  expect(graph.out('A').map((l) => l.to)).toEqual(['C', 'B']);
  expect(deadEnds(graph, ['A', 'B', 'C', 'D'])).toEqual(['B', 'D']);
});

describe('waysOn', () => {
  test('linked songs come first, also with a key clash, then the best fits', () => {
    const ways = waysOn(pool[0], pool, graph, [], 6, 4);
    expect(ids(ways.map((w) => w.track))).toBe('BCDE');
    expect(ways.map((w) => !!w.link)).toEqual([true, true, false, false]);
  });

  test('a played song and its other versions do not come again', () => {
    const remix = track('F', { artist: 'D', title: 'Song D (Remix)' });
    expect(ids(waysOn(pool[0], [...pool, remix], graph, [pool[3]], 6, 9).map((w) => w.track))).toBe('BCE');
  });
});

describe('findRoute', () => {
  test.each<[string, Parameters<typeof findRoute>[2], string]>([
    ['only along links', { start: pool[0], length: 900, onlyLinks: true }, 'ACD'],
    ['a route ends where the links end', { start: pool[1], length: 900, onlyLinks: true }, 'B'],
    ['one song when the time is short', { start: pool[0], length: 200 }, 'A'],
  ])('%s', (_, wish, wanted) => expect(ids(findRoute(pool, graph, wish))).toBe(wanted));

  test('a long route never repeats a song and has the wished length', () => {
    const many = Array.from({ length: 60 }, (_, i) => track(`T${i}`, { energy: 4 + (i % 5), bpm: 120 + (i % 9), key: `${1 + (i % 12)}A` }));
    const route = findRoute(many, graphOf([], many.map((t) => t.id)), { length: 3600 });
    expect(new Set(route.map((t) => t.id)).size).toBe(route.length);
    expect(route.reduce((sum, t) => sum + t.duration, 0)).toBe(3600);
    expect(Math.max(...route.map((t) => t.energy!))).toBe(8);
  });

  test('no songs, no route', () => expect(findRoute([], graphOf([], []), { length: 600 })).toEqual([]));
});
