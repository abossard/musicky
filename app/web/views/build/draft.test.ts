import { describe, expect, it } from 'vitest';
import { graphOf, newLink } from '../../../core/graph';
import { apply, EMPTY_SESSION } from '../../../core/session';
import type { Track } from '../../../core/types';
import { changesToCheck, inGoodOrder } from './arrange';
import { draftPool, draftSet } from './draft';

const track = (n: number, bpm: number): Track => ({
  id: `t${n}`, file: `${n}.mp3`, folder: 'club', artist: `Artist ${n}`, title: `Title ${n}`, key: `${(n % 12) + 1}A`, energy: 3 + (n % 7), duration: 200 + (n % 5) * 60,
  grid: { bpm, period: 60 / bpm, firstDownbeat: 0, confidence: null }, bars: 1, sections: [], loud: '9', x: null, y: null, tags: [], cues: 0,
  inVirtualDj: false, answers: 0, sources: [], missing: false, sound: `sound ${n}`,
});
/** Most tracks are near 126 BPM. Some are at a rare tempo, and they are the first by tempo. */
const pool = Array.from({ length: 200 }, (_, n) => track(n, n % 10 === 0 ? 84 + n / 20 : 122 + (n % 8)));

describe('draft', () => {
  it('uses the songs around the usual tempo, and all songs when there are few', () => {
    expect(draftPool(pool, { scope: [], set: [] })).toMatchObject({ tracks: { length: 180 }, otherTempo: pool.length - 180 });
    expect(draftPool(pool.slice(0, 30), { scope: [], set: [] })).toMatchObject({ tracks: { length: 30 }, otherTempo: 0 });
    expect(draftPool([{ ...pool[1], missing: true }], { scope: [], set: [] }).tracks).toEqual([]);
    expect(draftPool(pool, { scope: ['a folder without songs'], set: [] }).tracks).toEqual([]);
  });
  it('takes one file of each song, the one in the set', () => {
    const copies = [pool[1], { ...pool[1], id: 'copy' }];
    expect(draftPool(copies, { scope: [], set: [] }).tracks).toHaveLength(1);
    expect(draftPool(copies, { scope: [], set: [{ id: 'copy', phase: 'peak' }] }).tracks.map((t) => t.id)).toEqual(['copy']);
  });
  it('gives equal parts to the phases', () => {
    expect(draftSet(['a', 'b', 'c', 'd', 'e'], ['warm', 'peak']).map((s) => s.phase)).toEqual(['warm', 'warm', 'warm', 'peak', 'peak']);
  });
});

it('a good order keeps all tracks and links, needs fewer checks, and uses all phases', () => {
  const picked = [...pool.slice(0, 36), { ...pool[3], id: 'copy' }];
  const known = new Map(picked.map((t) => [t.id, t]));
  const state = apply(EMPTY_SESSION, { type: 'add', ids: ['gone', ...known.keys()] });
  const set = inGoodOrder(state, known, graphOf([newLink('t5', 't20')], known.keys()));
  expect(set.map((s) => s.id).toSorted()).toEqual(state.set.map((s) => s.id).toSorted());
  expect(changesToCheck(set, known)).toBeLessThan(changesToCheck(state.set, known));
  expect([...new Set(set.map((s) => s.phase))]).toEqual(state.phases);
  expect(set.at(-1)!.id).toBe('gone');
  const places = ['t3', 'copy'].map((id) => set.findIndex((s) => s.id === id));
  expect(Math.abs(places[0] - places[1])).toBeGreaterThan(1);
  expect(set[set.findIndex((s) => s.id === 't5') + 1].id).toBe('t20');
});
