import { describe, expect, it } from 'vitest';
import { fit } from '../../../core/fit';
import { apply, EMPTY_SESSION } from '../../../core/session';
import type { Track } from '../../../core/types';
import { changesToCheck, inGoodOrder } from './arrange';
import { draft, nextTracks } from './draft';

const track = (n: number, bpm: number): Track => ({
  id: `t${n}`, file: `${n}.mp3`, folder: 'club', artist: `Artist ${n}`, title: `Title ${n}`, key: `${(n % 12) + 1}A`, energy: 3 + (n % 7), duration: 200 + (n % 5) * 60,
  grid: { bpm, period: 60 / bpm, firstDownbeat: 0, confidence: null }, bars: 1, sections: [], loud: '9', x: null, y: null, group: null, tags: [], cues: 0,
  inVirtualDj: false, answers: 0, sources: [], missing: false,
});
/** Most tracks are near 126 BPM. Some are at a rare tempo, and they are the first by tempo. */
const pool = Array.from({ length: 200 }, (_, n) => track(n, n % 10 === 0 ? 84 + n / 20 : 122 + (n % 8)));
const byId = new Map(pool.map((t) => [t.id, t]));
const tracksOf = (set: { id: string }[]) => set.map((s) => byId.get(s.id)!);

describe('draft', () => {
  it.each([20, 45, 60, 180])('fills about %i minutes', (amount) => {
    const seconds = tracksOf(draft({ amount, unit: 'minutes' }, pool, ['warm', 'peak'])).reduce((sum, t) => sum + t.duration, 0);
    expect(Math.abs(seconds / 60 - amount)).toBeLessThan(4);
  });
  it('uses the exact number of tracks, stays near the usual tempo, and uses all phases', () => {
    const set = draft({ amount: 16, unit: 'tracks' }, pool, ['warm', 'peak']);
    const tracks = tracksOf(set);
    expect(set).toHaveLength(16);
    expect(new Set(set.map((s) => s.phase))).toEqual(new Set(['warm', 'peak']));
    expect(tracks.slice(1).filter((t, i) => Math.abs(fit(tracks[i], t).tempo) > 6)).toEqual([]);
  });
  it('still works with a few tracks of any tempo', () => {
    expect(draft({ amount: 4, unit: 'tracks' }, [track(1, 80), track(2, 126), track(3, 174)], ['warm'])).not.toEqual([]);
  });
});

it('a good order keeps all tracks, needs fewer checks, and uses all phases', () => {
  const picked = [...pool.slice(0, 36), { ...pool[3], id: 'copy' }];
  const known = new Map(picked.map((t) => [t.id, t]));
  const state = apply(EMPTY_SESSION, { type: 'add', ids: ['gone', ...known.keys()] });
  const set = inGoodOrder(state, known);
  expect(set.map((s) => s.id).toSorted()).toEqual(state.set.map((s) => s.id).toSorted());
  expect(changesToCheck(set, known)).toBeLessThan(changesToCheck(state.set, known));
  expect([...new Set(set.map((s) => s.phase))]).toEqual(state.phases);
  expect(set.at(-1)!.id).toBe('gone');
  const places = ['t3', 'copy'].map((id) => set.findIndex((s) => s.id === id));
  expect(Math.abs(places[0] - places[1])).toBeGreaterThan(1);
});

it.each([['more', 1], ['calmer', -1]] as const)('%s energy gives only tracks on that side', (wish, side) => {
  const found = nextTracks(byId.get('t3')!, pool, [], wish, 10);
  expect(found).toHaveLength(10);
  expect(found.every((s) => (s.track.energy! - byId.get('t3')!.energy!) * side > 0)).toBe(true);
});
