import { describe, expect, test } from 'vitest';
import { nextFocus, type Focus, type FocusEvent } from './focus';
import { FREE, landingAt, nextHand, type Hand, type HandEvent, type Thing } from './hand';
import type { Layout } from './layout';

const BANDS = [{ energy: 5, from: 0, to: 100 }, { energy: 6, from: 100, to: 200 }];
const take = (thing: Thing): HandEvent => ({ type: 'take', thing, at: { x: 0, y: 0 } });
/** "b3 c20" are the songs near the pointer with their distances. */
const move = (x: number, near = '', e = 50): HandEvent => ({
  type: 'move', at: { x, y: 0 }, place: { t: x, e }, landing: { phase: 'peak', to: 2 },
  near: near.split(' ').filter(Boolean).map((n) => ({ song: n[0], distance: Number(n.slice(1)) })),
});
const song: Thing = { is: 'song', song: 'a' };

describe('the hand', () => {
  test.each<[string, HandEvent[], Partial<Hand>]>([
    ['nothing in the hand: a move changes nothing', [move(50, 'b0')], { is: 'free' }],
    ['a song that did not leave its place', [take(song), move(3, 'b0')], { is: 'song', far: false, on: null, landing: null }],
    ['a song on free water has a landing', [take(song), move(90)], { is: 'song', far: true, on: null, landing: { phase: 'peak', to: 2 } }],
    ['a near song pulls it in, so there is no landing', [take(song), move(90, 'b18')], { is: 'song', on: 'b', landing: null }],
    ['a song that is too far away does not', [take(song), move(90, 'b21')], { is: 'song', on: null }],
    ['the magnet holds longer than it pulls', [take(song), move(90, 'b5'), move(120, 'b30')], { on: 'b' }],
    ['until the pointer is far away', [take(song), move(90, 'b5'), move(130, 'b35')], { on: null }],
    ['a song that is only a bit nearer does not take over', [take(song), move(90, 'b5'), move(99, 'c4 b13')], { on: 'b' }],
    ['a song that is clearly nearer does', [take(song), move(90, 'b5'), move(99, 'c0 b13')], { on: 'c' }],
    ['a song never links to itself', [take(song), move(90, 'a0')], { on: null }],
    ['only one thing is in the hand', [take(song), take({ is: 'frame' })], { is: 'song' }],
    ['the route goes to a song', [take({ is: 'route', step: 3 }), move(90, 'b2')], { is: 'route', step: 3, on: 'b' }],
    ['a point of the energy line', [take({ is: 'wish', point: 1, line: [5, 5, 6] }), move(9, 'b0', 170)], { is: 'wish', line: [5, 6.2, 6] }],
    ['a frame', [take({ is: 'frame' }), move(70)], { is: 'frame', start: { x: 0, y: 0 }, at: { x: 70, y: 0 } }],
    ['let go', [take(song), move(90, 'b0'), { type: 'let go' }], { is: 'free' }],
  ])('%s', (_, events, wanted) => {
    expect(events.reduce((hand, event) => nextHand(hand, event, BANDS), FREE as Hand)).toMatchObject(wanted);
  });

  test.each([
    ['before the first song', 10, [], 'starter', 0],
    ['between two songs', 45, [], 'starter', 1],
    ['a song that is aside does not count', 95, [], 'starter', 2],
    ['the start of the next phase', 110, [], 'peak', 2],
    ['the song in the hand does not count', 110, ['a'], 'peak', 1],
    ['behind the end', 900, [], 'release', 3],
  ])('a song lands %s', (_, t, moving, phase, to) => {
    const at = { a: 20, b: 60, x: 80, c: 150 };
    const songs = Object.keys(at).map((id) => ({ id, phase: id === 'c' ? 'peak' : 'starter', onRoute: id !== 'x' }));
    const layout = { areas: ['starter', 'peak', 'release'].map((phase, i) => ({ phase, from: i * 100, to: i * 100 + 100, songs: 1 })), places: new Map(Object.entries(at).map(([id, t]) => [id, { t, e: 0 }])) };
    expect(landingAt({ songs } as never, layout as unknown as Layout, t, new Set(moving))).toEqual({ phase, to });
  });
});

describe('the focus', () => {
  // The route is a, b, c. The song d is aside, and it is a dead end, as c.
  const songs = [...'abcd'].map((id) => ({ id, onRoute: id !== 'd', isDeadEnd: id > 'b' }));
  const lines = [{ from: 'a', to: 'd', step: null }, { from: 'a', to: 'b', step: 0 }, { from: 'b', to: 'c', step: 1 }];
  const all: Focus = { is: 'all' };
  const on = (song: string): Focus => ({ is: 'song', song });
  const way = (from: string, to: string): Focus => ({ is: 'way', from, to });
  test.each<[string, Focus, FocusEvent, Focus]>([
    ['a tap on a song', all, { type: 'song', song: 'b' }, on('b')],
    ['a tap on a way out hears the change', on('a'), { type: 'song', song: 'd' }, way('a', 'd')],
    ['a second tap goes into that song', way('a', 'd'), { type: 'song', song: 'd' }, on('d')],
    ['a tap on a different way out', way('a', 'd'), { type: 'song', song: 'b' }, way('a', 'b')],
    ['a tap on a song that is not a way out', on('a'), { type: 'song', song: 'c' }, on('c')],
    ['a tap on a new song of the library', on('a'), { type: 'song', song: 'new' }, way('a', 'new')],
    ['a second tap on it waits for the link', way('a', 'new'), { type: 'song', song: 'new' }, way('a', 'new')],
    ['a tap on a line', all, { type: 'way', from: 'b', to: 'c' }, way('b', 'c')],
    ['on, at the start', all, { type: 'on' }, on('a')],
    ['on, along the route before a better link', on('a'), { type: 'on' }, on('b')],
    ['on, into the chosen song', way('a', 'd'), { type: 'on' }, on('d')],
    ['on, at the end', on('c'), { type: 'on' }, on('c')],
    ['back, along the route', on('b'), { type: 'back' }, on('a')],
    ['back, along a link', on('d'), { type: 'back' }, on('a')],
    ['back, from a way to its song', way('a', 'd'), { type: 'back' }, on('a')],
    ['turn to the first way', on('a'), { type: 'turn', by: 1 }, way('a', 'd')],
    ['turn to the last way', on('a'), { type: 'turn', by: -1 }, way('a', 'new')],
    ['turn around at the end', way('a', 'new'), { type: 'turn', by: 1 }, way('a', 'd')],
    ['turn without a song', all, { type: 'turn', by: 1 }, all],
    ['the first dead end', on('a'), { type: 'dead end', by: 1 }, on('c')],
    ['the next dead end', on('c'), { type: 'dead end', by: 1 }, on('d')],
    ['the dead end before', on('c'), { type: 'dead end', by: -1 }, on('d')],
    ['less, from a way', way('a', 'd'), { type: 'less' }, on('a')],
    ['less, from a song', on('a'), { type: 'less' }, all],
    ['all', way('a', 'd'), { type: 'all' }, all],
  ])('%s', (_, focus, event, wanted) => {
    expect(nextFocus(focus, event, { songs, lines } as never, ['d', 'b', 'new'])).toEqual(wanted);
  });
});
