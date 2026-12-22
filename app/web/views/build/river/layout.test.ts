import { describe, expect, test } from 'vitest';
import type { TrackId } from '../../../../core/types';
import { CELL, energyAt, heightOf, inTime, layoutRiver, timeOnRoute, type Layout, type PlacedSong, type RiverMap, type Room } from './layout';

const PHASES = ['starter', 'buildup', 'peak', 'release', 'feature'];
const ENERGY = [[5, 6, 6, 7], [6, 6, 7, 7], [7, 7, 8, 9], [6, 7, 7, 8], [5, 6, 7, 7]];

/** The same evening in each run. Each `every`th song is on the route. Links go forward, and some go back. */
function evening(count: number, { every = 3, phases = PHASES, links = count * 2.5 } = {}): RiverMap {
  let seed = 11;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const songs = Array.from({ length: count }, (_, i): PlacedSong => {
    const phase = Math.floor((i / count) * phases.length);
    return { id: `s${i}`, phase: phases[phase], energy: ENERGY[phase % 5][Math.floor(random() * 4)] + random() * 0.8 - 0.4, onRoute: i % every === 0 };
  });
  const pairs = Array.from({ length: links }, () => {
    const from = Math.floor(random() * count);
    const to = Math.max(0, Math.min(count - 1, from + Math.round((random() - 0.15) * (count / 3))));
    return { from: `s${from}`, to: `s${to}` };
  });
  return { phases, songs, links: pairs.filter((l) => l.from !== l.to) };
}

const ROOMS: Record<string, Room> = {
  laptop: { time: 1360, energy: 560, upright: false },
  small: { time: 1000, energy: 460, upright: false },
  phone: { time: 480, energy: 350, upright: true },
};

const nearest = ({ places }: Layout, cell: { time: number; energy: number }) => {
  const all = [...places.values()];
  return Math.min(...all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.max(Math.abs(a.t - b.t) / cell.time, Math.abs(a.e - b.e) / cell.energy))));
};

describe.each(Object.entries(ROOMS))('on a %s', (_, room) => {
  test.each([[12, 1], [12, 3], [40, 1], [40, 3], [120, 1], [120, 5]])('%d songs, each %dth on the route: no cover is on another one, and all are at their energy and in their phase', (count, every) => {
    const map = evening(count, { every });
    const layout = layoutRiver(map, room);
    expect(nearest(layout, room.upright ? CELL.upright : CELL.wide)).toBeGreaterThan(0.999);
    for (const song of map.songs) {
      const place = layout.places.get(song.id)!;
      const area = layout.areas.find((a) => a.phase === song.phase)!;
      const band = layout.bands.find((b) => b.energy === Math.round(song.energy))!;
      expect([place.t > area.from, place.t < area.to, place.e > band.from, place.e < band.to]).toEqual([true, true, true, true]);
    }
    if (!room.upright) expect(layout.height / layout.length).toBeCloseTo(room.energy / room.time);
  });

  test('the route always goes on in time, and so do the links in a phase', () => {
    const map = evening(120);
    const { places } = layoutRiver(map, room);
    const time = (id: TrackId) => places.get(id)!.t;
    const route = map.songs.filter((s) => s.onRoute).map((s) => time(s.id));
    expect(route).toEqual(route.toSorted((a, b) => a - b));
    const phase = new Map(map.songs.map((s) => [s.id, s.phase]));
    const inside = map.links.filter((l) => phase.get(l.from) === phase.get(l.to));
    const back = inside.filter((l) => time(l.to) < time(l.from));
    // Only a link that makes a circle with the route or with a better link goes back.
    expect(back.length).toBeLessThan(inside.length / 4);
  });

  /** How far the songs move on the screen, as a share of the cell. The view always shows the full river. */
  const moves = (before: Layout, after: Layout) =>
    [...before.places]
      .map(([id, a]) => {
        const b = after.places.get(id)!;
        const cell = room.upright ? CELL.upright : CELL.wide;
        return Math.max((Math.abs(a.t / before.length - b.t / after.length) * before.length) / cell.time, (Math.abs(a.e / before.height - b.e / after.height) * before.height) / cell.energy);
      })
      .sort((a, b) => a - b);

  test.each([
    ['a new link', (map: RiverMap): RiverMap => ({ ...map, links: [...map.links, { from: 's30', to: 's24' }] })],
    ['a new song', (map: RiverMap): RiverMap => ({ ...map, songs: [...map.songs.slice(0, 20), { id: 'new', phase: map.songs[20].phase, energy: 7, onRoute: false }, ...map.songs.slice(20)] })],
    ['a song leaves the route', (map: RiverMap): RiverMap => ({ ...map, songs: map.songs.map((s) => (s.id === 's21' ? { ...s, onRoute: false } : s)) })],
  ])('%s moves little', (_, change) => {
    const map = evening(48);
    const moved = moves(layoutRiver(map, room), layoutRiver(change(map), room));
    expect(moved[Math.floor(moved.length / 2)]).toBeLessThan(0.4);
    expect(moved[Math.floor(moved.length * 0.9)]).toBeLessThan(1.2);
  });
});

test.each<[string, string, [string, string][], string]>([
  ['the order of the set stays', 'a b c d', [], 'a b c d'],
  ['a song goes before the song that it goes into', 'a b c d', [['d', 'b']], 'a d b c'],
  ['the route keeps its order', '1 2 a 3', [['3', '1'], ['a', '1']], 'a 1 2 3'],
  ['the first link wins in a circle', 'a b c', [['c', 'a'], ['a', 'c']], 'c a b'],
  ['a chain moves together', 'a b c d', [['d', 'c'], ['c', 'a']], 'd c a b'],
])('in a phase, %s', (_, set, links, wanted) => {
  const songs = set.split(' ').map((id): PlacedSong => ({ id, phase: 'peak', energy: 7, onRoute: /\d/.test(id) }));
  expect(inTime(songs, links.map(([from, to]) => ({ from, to }))).map((s) => s.id).join(' ')).toBe(wanted);
});

test.each([['no songs', 0], ['one song', 1]])('%s: each phase has a place', (_, count) => {
  for (const room of Object.values(ROOMS)) {
    const { areas, places, length } = layoutRiver(evening(count), room);
    expect(areas.map((a) => a.songs)).toEqual([count, 0, 0, 0, 0]);
    expect(Math.min(...areas.map((a) => a.to - a.from))).toBeGreaterThan(80);
    expect([areas.at(-1)!.to, places.size]).toEqual([expect.closeTo(length), count]);
  }
});

test.each([
  ['the first song', [100, 200, 600], 1 / 6, 100],
  ['between two songs', [100, 200, 600], 1 / 3, 150],
  ['the last song', [100, 200, 600], 5 / 6, 600],
  ['the start is before the first song', [100, 200, 600], 0, 50],
  ['the end is in the river', [100, 200, 600], 1, 700],
  ['one song: along the full river', [100], 0.5, 350],
])('a part of the route: %s', (_, times, part, wanted) => expect(timeOnRoute(times, 700, part)).toBeCloseTo(wanted));

test('an energy and its height are the same thing', () => {
  const { bands } = layoutRiver(evening(40), ROOMS.laptop);
  for (const energy of [4.5, 5, 6.2, 7.49, 7.51, 9.4]) expect(energyAt(bands, heightOf(bands, energy))).toBeCloseTo(energy);
});
