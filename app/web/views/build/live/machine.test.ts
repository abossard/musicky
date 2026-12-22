import { describe, expect, test } from 'vitest';
import { graphOf } from '../../../../core/graph';
import type { Track } from '../../../../core/types';
import { next, nextSong, OFF, wayFrom, type Live, type LiveEvent } from './machine';

const on = (trail: string, taken: string | null = null, lost = ''): Live => ({ is: 'on', trail: [...trail], taken, lost: [...lost] });
const over = (trail: string): Live => ({ is: 'over', trail: [...trail] });

test.each<[string, Live, LiveEvent, Live]>([
  ['it starts with one song', OFF, { type: 'start', song: 'a' }, on('a')],
  ['the next song comes in', on('a'), { type: 'enters', song: 'b' }, on('ab')],
  ['the same song does not come in two times', on('ab'), { type: 'enters', song: 'b' }, on('ab')],
  ['the person takes a way out', on('a'), { type: 'take', song: 'x' }, on('a', 'x')],
  ['the person takes a different one', on('a', 'x'), { type: 'take', song: 'y' }, on('a', 'y')],
  ['the song that plays is no way out', on('a'), { type: 'take', song: 'a' }, on('a')],
  ['the song that the person took comes in', on('a', 'x'), { type: 'enters', song: 'x' }, on('ax')],
  ['the route was faster, and the wish stays', on('a', 'x'), { type: 'enters', song: 'b' }, on('ab', 'x')],
  ['a song does not load', on('a', 'x'), { type: 'lost', song: 'x' }, on('a', null, 'x')],
  ['the person tries it again', on('a', null, 'x'), { type: 'take', song: 'x' }, on('a', 'x')],
  ['a stop after some songs keeps the trail', on('ab', 'x'), { type: 'stop' }, over('ab')],
  ['a stop in the first song ends it', on('a'), { type: 'stop' }, OFF],
  ['the trail closes', over('ab'), { type: 'close' }, OFF],
  ['nothing plays, so there is no way out', over('ab'), { type: 'take', song: 'x' }, over('ab')],
  ['a new start', over('ab'), { type: 'start', song: 'c' }, on('c')],
])('%s', (_, live, event, wanted) => expect(next(live, event)).toEqual(wanted));

test.each<[string, Live, string, string | null]>([
  ['the route goes on', on('ab'), 'abcd', 'c'],
  ['what the person took goes first', on('ab', 'x'), 'abcd', 'x'],
  ['after a way out, the route goes on where it was', on('abx'), 'abcd', 'c'],
  ['a song that played does not come again', on('acb'), 'abcd', 'd'],
  ['a song that does not load is left out', on('ab', null, 'c'), 'abcd', 'd'],
  ['no song of the trail is on the route', on('x'), 'abcd', 'a'],
  ['the end of the route', on('d'), 'abcd', null],
  ['it is off', OFF, 'abcd', null],
])('the next song: %s', (_, live, route, wanted) => expect(nextSong(live, [...route])).toBe(wanted));

describe('the way from the present song', () => {
  const track = (id: string): Track =>
    ({ id, bars: 112, loud: '8'.repeat(112), grid: { bpm: 120, period: 0.5, firstDownbeat: 0, confidence: null }, sections: [['intro', 0, 16], ['drop', 16, 96], ['outro', 96, 112]].map(([label, start, end]) => ({ label, start, end })) }) as Track;
  const songs = { route: ['a', 'b'], byId: new Map(['a', 'b', 'x'].map((id) => [id, track(id)])), graph: graphOf([], []) };
  test.each<[string, Live, number, { into: string; out: number } | null]>([
    ['the route waits for the outro', on('a'), 32, { into: 'b', out: 96 }],
    ['what the person took comes at the next phrase', on('a', 'x'), 32, { into: 'x', out: 32 }],
    ['the route is late, so it takes a later place', on('a'), 100, { into: 'b', out: 104 }],
    ['no song is left', on('ab'), 32, null],
  ])('%s', (_, live, bar, wanted) => {
    const way = wayFrom(live, songs.byId.get('a')!, bar, songs);
    expect(way && { into: way.into.id, out: way.change.out }).toEqual(wanted);
  });
});
