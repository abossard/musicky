import { describe, expect, test } from 'vitest';
import { deadEnds, graphOf, linkId, newLink, waysOn, type Link, type WaysWish } from './graph';
import type { Track } from './types';

const track = (id: string, change: Partial<Track> & { bpm?: number } = {}): Track =>
  ({ id, artist: id, title: `Song ${id}`, key: '8A', energy: 6, duration: 300, missing: false, x: 0.5, y: 0.5, bars: 150, sections: [], loud: '', grid: { bpm: change.bpm ?? 124, period: 0.48, firstDownbeat: 0, confidence: 90 }, ...change }) as Track;
const link = (from: string, to: string, rating: Link['rating'] = 2): Link => ({ ...newLink(from, to), rating });

const pool = [track('A', { energy: 4 }), track('B', { energy: 6 }), track('C', { energy: 8, key: '2B' }), track('D', { energy: 6, sound: 'd' }), track('E', { energy: 6, key: '9A' })];
const graph = graphOf([link('A', 'C'), link('C', 'D', 3), link('A', 'B', 1), link('B', 'gone')], pool.map((t) => t.id));

test('the graph knows only links between known tracks', () => {
  expect(graph.links.map((l) => linkId(l.from, l.to))).toEqual(['A>C', 'C>D', 'A>B']);
  expect(graph.out('A').map((l) => l.to)).toEqual(['C', 'B']);
  expect(deadEnds(graph, ['A', 'B', 'C', 'D'])).toEqual(['B', 'D']);
});

describe('waysOn', () => {
  const remix = track('F', { artist: 'D', title: 'Song D (Remix)' });
  const strong = track('G', { energy: 9 });
  const copy = { ...pool[3], id: 'H' };
  const library = [...pool, remix, strong, copy];
  const [a, , , d] = pool;
  test.each<[string, Partial<WaysWish>, string]>([
    ['linked songs first, also with a key clash, then songs of the set, then new ones', { set: pool }, 'B:link C:link D:set E:set F:library G:library'],
    ['a played track and its copies do not come again, but its remix can', { set: [a, d], played: [d] }, 'B:link C:link E:library F:library G:library'],
    ['more energy', { set: pool, energy: 'more' }, 'B:link C:link D:set E:set F:library G:library'],
    ['calmer', { set: pool, energy: 'calmer' }, 'B:link C:link'],
    ['a song of the crate is a way, but not one of the set', { set: pool, crate: new Set(['E']) }, 'B:link C:link D:set E:crate F:library G:library'],
  ])('%s', (_, wish, wanted) => {
    const ways = waysOn(a, { graph, set: [], library, played: [], energy: 'same', ...wish });
    expect(ways.map((w) => `${w.track.id}:${w.of}`).sort().join(' ')).toBe(wanted);
    expect(ways.map((w) => w.of).join()).toBe(wanted.replace(/ ?\w+:(\w+)/g, ',$1').slice(1));
  });
});
