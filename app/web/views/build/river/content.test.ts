import { expect, test } from 'vitest';
import { graphOf, newLink } from '../../../../core/graph';
import type { SetItem, Track } from '../../../../core/types';
import { contentOf, energyToWish, waysFrom, wishToEnergy, type SetData } from './content';

const track = (id: string, energy: number, key = '8A'): Track => ({
  id, file: `${id}.mp3`, folder: 'new', artist: 'Artist', title: `${id} (Extended Mix)`, key, energy, duration: 300,
  grid: { bpm: 125, period: 0.48, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [], loud: '', x: 0.5, y: 0.5, group: null, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false,
});
const TRACKS = [track('a', 5), track('b', 6), track('c', 7), track('d', 8, '2B'), track('new', 7), track('e', 9)];

/** "a:starter b*:peak" is a set. The star means aside. */
function data(set: string, links: string): SetData {
  const items = set.split(' ').map((word): SetItem => {
    const [id, phase] = word.split(':');
    return { id: id[0] === 'g' ? 'gone' : id.replace('*', ''), phase, ...(id.endsWith('*') && { aside: true }) };
  });
  return { phases: ['starter', 'peak', 'end'], set: items, tracks: new Map(TRACKS.map((t) => [t.id, t])), graph: graphOf(links.split(' ').filter(Boolean).map((l) => newLink(l[0], l[1])), TRACKS.map((t) => t.id)) };
}
const SET = 'a:starter b*:starter c:peak d:peak e:end';

test('the river knows the route, the links, the dead ends and the thin places', () => {
  const { songs, lines, waysInto } = contentOf(data(SET, 'ab bc de an'));
  expect(songs.map((s) => [s.title, s.order, s.isDeadEnd])).toEqual([['a', 1, false], ['b', null, false], ['c', 2, true], ['d', 3, false], ['e', 4, false]]);
  // The route goes from d to e along a link. The other steps have no link yet.
  expect(lines.map((l) => `${l.from}${l.to} ${l.rating ?? 'open'} ${l.step ?? '-'} ${l.weak ?? ''}`.trim())).toEqual(['ab 2 -', 'bc 2 -', 'de 2 2 keys clash', 'ac open 0', 'cd open 1 keys clash']);
  expect(waysInto).toEqual([0, 1, 1]);
});

test('a song that left the library is not in the river, and the route goes on without it', () => {
  const { songs, lines } = contentOf(data('a:starter gone:starter c:peak', ''));
  expect(songs.map((s) => s.order)).toEqual([1, 2]);
  expect(lines.map((l) => [l.from, l.to])).toEqual([['a', 'c']]);
});

test('the ways out can have new songs', () => {
  const set = data(SET, 'ab');
  expect(waysFrom('a', ['b', 'new', 'd', 'unknown'], contentOf(set), set).map((w) => [w.song.id, w.isNew, w.weak])).toEqual([['b', false, null], ['new', true, null], ['d', false, 'keys clash']]);
});

test('the energy line of the wish goes from the calmest song to the strongest one', () => {
  const content = contentOf(data(SET, ''));
  expect([1, 5.5, 10].map((wish) => wishToEnergy(content, wish))).toEqual([5, 7, 9]);
  for (const wish of [1, 2.3, 5.5, 9.9, 10]) expect(energyToWish(content, wishToEnergy(content, wish))).toBeCloseTo(wish);
  expect([energyToWish(content, 2), energyToWish(content, 11)]).toEqual([1, 10]);
});
