import { createElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test, vi } from 'vitest';
import { EMPTY_SESSION } from '../../core/session';
import type { SetItem } from '../../core/types';

const state = vi.hoisted(() => ({ session: {} as Record<string, unknown>, sessions: [], byId: new Map<string, { title: string }>() }));
vi.mock('../store', () => ({ useStore: (select: (s: typeof state) => unknown) => select(state), act: vi.fn(), sessions: {} }));
// A closed panel has no content.
vi.mock('./Popover', () => ({ Popover: ({ children }: { children: (close: () => void) => ReactNode }) => children(() => undefined) }));
const { CompareDialog } = await import('./CompareDialog');
const { SnapshotMenu } = await import('./SnapshotMenu');
const { lost } = await import('./SessionMenu');

/** "a b*:peak" is two set items, and b is in the crate. */
const setOf = (text: string): SetItem[] =>
  text.split(' ').map((part) => {
    const [id, phase = 'starter'] = part.replace('*', '').split(':');
    return { id, phase, ...(part.includes('*') && { aside: true as const }) };
  });

for (const id of 'abcdx') state.byId.set(id, { title: id });
const snapshotOf = (set: string) => ({ id: 1, name: 'First idea', created: '2026-01-01T12:00:00Z', state: { ...EMPTY_SESSION, set: setOf(set) } });
const page = (element: ReactElement) => renderToStaticMarkup(element);

const crate = (count: string) => `${count} moved to or from the crate`;

test.each<[string, string, string, string, Record<string, string[]>]>([
  ['counts only the set, and so do the positions', 'a b* c', 'a b* c d', '2 tracks. The set has 3 tracks', { '1 track added': ['d: position 3, starter'] }],
  ['a new track of the crate', 'a', 'a b*', '1 track. The set has 1 track', { [crate('1 track')]: ['b: in the crate now'] }],
  ['a track of the crate that is deleted', 'a b*', 'a', '1 track. The set has 1 track', { [crate('1 track')]: ['b: removed from the crate'] }],
  ['a track that moved to the crate', 'a b c', 'a b* c', '3 tracks. The set has 2 tracks', { [crate('1 track')]: ['b: in the crate now'] }],
  ['a track that moved into the set', 'a b*', 'a b', '1 track. The set has 2 tracks', { [crate('1 track')]: ['b: in the set now'] }],
  ['removed and moved tracks', 'x* a b c d', 'x* c a b', '4 tracks. The set has 3 tracks', { '1 track removed': ['d: was at position 4, starter'], '1 track moved': ['c: from position 3 to 1'] }],
  ['a new phase in the crate', 'a b*', 'a b*:peak', '1 track. The set has 1 track', { '1 track in a different phase': ['b: from starter to peak, in the crate'] }],
])('the compare window: %s', (_, before, now, counts, parts) => {
  state.session = { state: { ...EMPTY_SESSION, set: setOf(now) } };
  const html = page(createElement(CompareDialog, { snapshot: snapshotOf(before), onClose: () => undefined }));
  expect(html).toContain(`with ${counts} now.`);
  const shown = [...html.matchAll(/<section><h3>(.*?)<\/h3>(.*?)<\/section>/g)].map(([, title, list]) => [
    title,
    [...list.matchAll(/<span class="cut">(.*?)<\/span><small class="cut">(.*?)<\/small>/g)].map(([, track, text]) => `${track}: ${text}`),
  ]);
  expect(Object.fromEntries(shown)).toEqual(parts);
});

test('a snapshot line counts only the set', () => {
  state.session = { snapshots: [snapshotOf('a b* c')] };
  expect(page(createElement(SnapshotMenu))).toContain('<small class="cut">2 tracks · ');
});

test.each([
  ['a b', 'This removes its set of 2 tracks.'],
  ['a b* c', 'This removes its set of 2 tracks and its crate of 1 track.'],
  ['a*', 'This removes its crate of 1 track.'],
])('the question to delete a session with "%s" counts the set and the crate apart', (set, wanted) => {
  expect(lost(setOf(set), 0)).toBe(wanted);
});
