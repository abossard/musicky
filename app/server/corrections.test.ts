import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import type { TrackEdit } from '../core/edits';
import type { Track } from '../core/types';
import { createCorrections } from './corrections';

const tracks = [{ id: 'a' }, { id: 'b' }] as Track[];
const DROP = { start: 16.5, end: 48.5, label: 'drop' } as const;
const edit: TrackEdit = { grid: { source: 'person', bpm: 120, period: 0.5, firstDownbeat: 0.25 }, sections: [DROP] };
const file = (change: object = {}) => JSON.stringify({ schema: 'song-corrections/1', program: 'bossylights', grid: { bpm: 120, period: 0.5, first_downbeat: 0.25 }, sections: [{ ...DROP, kind: 'changed' }], ...change });

function start(home = mkdtempSync(join(tmpdir(), 'corrections-')), songOf: Parameters<typeof createCorrections>[1] = () => null) {
  const news = vi.fn();
  const corrections = createCorrections(home, songOf, news);
  onTestFinished(async () => {
    await corrections.close();
    rmSync(home, { recursive: true, force: true });
  });
  const at = (...parts: string[]) => join(home, 'corrections', ...parts);
  /** As a different program writes: a new file takes the place of the old one. */
  const put = (id: string, name: string, text: string) => {
    mkdirSync(at(id), { recursive: true });
    writeFileSync(at(id, `.${name}`), text);
    renameSync(at(id, `.${name}`), at(id, name));
  };
  return { home, corrections, news, at, put, own: () => JSON.parse(readFileSync(at('a', 'musicky.json'), 'utf8')) };
}

afterEach(() => vi.restoreAllMocks());

test('Musicky writes its own file after each change, and never the file of a different program', async () => {
  const { corrections, at, put, own } = start();
  put('a', 'bossylights.json', file());
  await corrections.save({ a: edit });
  expect(own()).toEqual({ schema: 'song-corrections/1', program: 'musicky', saved: expect.any(String), song: { id: 'a' }, grid: { bpm: 120, period: 0.5, first_downbeat: 0.25 }, sections: [DROP] });
  await corrections.save({ a: { sections: [DROP] }, b: edit });
  expect(own()).not.toHaveProperty('grid');
  // The same edits in new objects are no change.
  const { saved } = own();
  await new Promise((done) => setTimeout(done, 5));
  await corrections.save({ a: { sections: [{ ...DROP }] }, b: { ...edit } });
  expect(own().saved).toBe(saved);
  await corrections.save({});
  expect([existsSync(at('a', 'musicky.json')), existsSync(at('b')), readFileSync(at('a', 'bossylights.json'), 'utf8')]).toEqual([false, false, file()]);
});

test('a new start writes only what is missing, and an empty database takes no work away', async () => {
  const first = start();
  await first.corrections.save({ a: edit });
  const { saved } = first.own();
  const second = start(first.home);
  await second.corrections.save({ a: edit });
  expect(second.own().saved).toBe(saved);
  await start(first.home).corrections.save({});
  expect(second.own().saved).toBe(saved);
});

test.each([['at the next change', false], ['after a new start', true]])('a file from before the library was ready gets the place of the song %s', async (_, isNewStart) => {
  let song: { path: string; seconds: number } | null = null;
  const first = start(undefined, () => song);
  await first.corrections.save({ a: edit });
  song = { path: '/m/a.mp3', seconds: 200 };
  await (isNewStart ? start(first.home, () => song) : first).corrections.save({ a: edit });
  expect(first.own().song).toMatchObject({ id: 'a', ...song });
});

test('the corrections of a different program come to the tracks, now and after each change', async () => {
  const { corrections, news, put, at } = start();
  expect(corrections.addTo(tracks)).toBe(tracks);
  put('a', 'bossylights.json', file());
  await expect.poll(() => news.mock.calls.length, { timeout: 5000 }).toBe(1);
  expect(corrections.addTo(tracks)).toEqual([{ id: 'a', others: { bossylights: edit } }, { id: 'b' }]);
  put('a', 'bossylights.json', file({ grid: undefined }));
  await expect.poll(() => corrections.addTo(tracks)[0].others, { timeout: 5000 }).toEqual({ bossylights: { sections: [DROP] } });
  rmSync(at('a', 'bossylights.json'));
  await expect.poll(() => corrections.addTo(tracks), { timeout: 5000 }).toBe(tracks);
});

test.each([
  ['a form that Musicky does not know', file({ schema: 'song-corrections/2' })],
  ['a wrong name', file({ sections: [{ ...DROP, label: 'groove' }] })],
  ['a file that is not complete', file().slice(0, 40)],
  ['nothing', file({ grid: undefined, sections: [] })],
])('%s does not count', async (_, text) => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { home, put } = start();
  put('a', 'bossylights.json', text);
  expect(start(home).corrections.addTo(tracks)).toBe(tracks);
});
