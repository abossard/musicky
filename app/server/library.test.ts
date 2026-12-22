import { mkdir, readFile, rm, truncate, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import Fastify from 'fastify';
import { afterAll, expect, onTestFinished, test } from 'vitest';
import type { Library, ServerEvent } from '../core/types';
import { writeCurves } from '../test/fixtures/curves';
import { prepareLibrary, type TestLibrary } from '../test/fixtures/make-library';
import { nameFolders } from './composeLibrary';
import { openDatabase } from './database';
import { createLibrary, registerLibrary } from './library';
import { readFileName } from './trackImport';
import { waveFile } from './waves';

const FOLDER = join(import.meta.dirname, '../../.work/tests/library', String(process.pid));
afterAll(() => rm(FOLDER, { recursive: true, force: true }));

function open(files: TestLibrary) {
  const db = openDatabase(join(files.home, 'musicky.db'));
  onTestFinished(() => void db.close());
  const sent: ServerEvent[] = [];
  const config = { port: 0, production: false, home: files.home, analysisDir: files.analysisDir, virtualDjDir: files.virtualDjDir, pythonProject: '' };
  return { library: createLibrary(db, config, { send: (event) => sent.push(event) }), sent };
}

const byTitle = (library: Library, title: string) => library.tracks.filter((t) => t.title.startsWith(title));

test.each([
  ['Mara Linden - Morning Ferry (Original Mix).mp3', 'Mara Linden', 'Morning Ferry (Original Mix)', null],
  ['Zoe, Tim & Al - Go On (Extended Mix) 2024 [124 B Minor].mp3', 'Zoe, Tim & Al', 'Go On (Extended Mix)', '10A'],
  ['Go On (Extended Mix) 2023 [128 Gb Major]-DESKTOP-ABC1234.mp3', '', 'Go On (Extended Mix)', '2B'],
  ['Zoe - Go On (feat. Al) [Tim Remix] 2025 [130 C Minor].mp3', 'Zoe', 'Go On (feat. Al) [Tim Remix]', '5A'],
  ['Paper Moons - Live (Clean) - Nova Lane ft Al 2024 [125 8A].mp3', 'Nova Lane ft Al', 'Paper Moons - Live (Clean)', '8A'],
  ["Say 'It' - The Two 2021 [126 9A] 1.mp3", 'The Two', "Say 'It'", '9A'],
  ['Lights On - \uFEFFMls 2019 [124 F#m].MP3', 'Mls', 'Lights On', '11A'],
])('the file name %s gives artist, title and key', (file, artist, title, key) => {
  expect(readFileName(file)).toEqual({ artist, title, key });
});

test.each([
  ['the last part of the path', ['/m/2024_05', '/m/2024_06'], {}, ['2024_05', '2024_06']],
  ['more of the path for two folders with the same name', ['/m/May/Club', '/m/June/Club', '/m/New'], {}, ['May/Club', 'June/Club', 'New']],
  ['the same name as before, when a second folder with this name comes', ['/m/May/Club', '/m/June/Club'], { '/m/May/Club': 'Club' }, ['Club', 'June/Club']],
  ['the whole path when all of it is in use', ['/a/b'], { '/m/x': 'b', '/m/y': 'a/b' }, ['/a/b']],
])('a folder gets %s', (_, folders, known, names) => {
  const named = nameFolders(folders, known as Record<string, string>);
  expect(folders.map((folder) => named[folder])).toEqual(names);
});

test('the first import knows all about the tracks', async () => {
  const { library, sent } = open(await prepareLibrary(join(FOLDER, 'first')));
  await library.refresh();
  const { tracks, groups, coverage, version } = library.read();

  expect(sent).toEqual([{ type: 'library', version }]);
  expect(groups.map((g) => g.name)).toEqual(['Vocal house', 'Dark techno', 'Calm melodies']);
  expect(coverage).toEqual({ tracks: 14, missing: 0, candidates: { allin1: 10, dropdetector: 10 }, withKey: 14, withEnergy: 12, inVirtualDj: 9, withAnswers: 3, withWave: 14 });
  expect(new Set(tracks.map((t) => t.folder))).toEqual(new Set(['Starters', '2026-01/Club', '2026-02/Club']));

  const [hold] = byTitle(library.read(), 'Hold The Line');
  expect(hold).toMatchObject({ artist: 'Juno Hale ft Amari Stone', key: '8A', energy: 6, tags: ['vocal'], genres: ['House'], release: { album: 'Hold The Line', label: 'Harbour Records', year: 2025, isrc: 'ZZTST2500001' }, cover: expect.stringMatching(/^[0-9a-f]{12}$/), cues: 3, inVirtualDj: true, bars: 48, group: 0, missing: false, sources: ['allin1', 'dropdetector'] });
  expect(hold.sections[2]).toEqual({ label: 'drop', start: 8, end: 16, energy: 10, confidence: 71, nominal: false });
  expect(hold.loud).toMatch(/^\d{8}9{8}\d{32}$/);
  expect(byTitle(library.read(), 'Glasshouse')).toMatchObject([{ artist: 'Lantern Road', key: '9A', energy: null, inVirtualDj: false }]);

  expect(byTitle(library.read(), 'Say It Twice')[0].release).toEqual({ remixer: 'Kassette 9' });

  const detail = library.track(hold.id);
  expect(detail.path).toBe(library.pathOf(hold.id));
  expect(detail.lanes.vocal).toHaveLength(48);
  expect(Buffer.from(detail.peaks, 'base64').length / detail.peakRate).toBeCloseTo(hold.duration, 0);
  expect(detail.events.find((e) => e.kind === 'drop')).toMatchObject({ bar: 8, confidence: 71 });
  expect(detail.virtualDjCues.map((c) => c.name)).toEqual(['Cue 1', 'Cue 2', 'Cue 3']);
});

type Change = (files: TestLibrary, id: string) => Promise<unknown>;
const HOLD = '2026-01/Club/Juno Hale ft Amari Stone - Hold The Line (Extended Mix).mp3';
const changes: [string, Change, object | null][] = [
  ['the MP3 file is gone, and Musicky still knows its tag', ({ music }) => rm(join(music, HOLD)), { missing: true, artist: 'Juno Hale ft Amari Stone', energy: 6 }],
  ['the person answers one more question', ({ analysisDir }, id) => writeFile(join(analysisDir, 'rounds/answers.json'), JSON.stringify({ a: { track: id }, b: { track: id } })), { answers: 2 }],
  ['the map is gone', ({ analysisDir }) => rm(join(analysisDir, 'map.json')), { x: null, y: null, group: null }],
  ['VirtualDJ is gone', ({ virtualDjDir }) => rm(virtualDjDir, { recursive: true }), { inVirtualDj: false, cues: 0 }],
  ['VirtualDJ is in the middle of a save, and its last songs stay', async ({ virtualDjDir }) => {
    const file = join(virtualDjDir, 'database.xml');
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.slice(0, text.lastIndexOf('</Song>')));
  }, { inVirtualDj: true, cues: 3 }],
  ['the analysis file is damaged, and the last good state stays', ({ analysisDir }, id) => writeFile(join(analysisDir, 'final', `${id}.json`), '{"grid":'), { bars: 48, title: 'Hold The Line (Extended Mix)' }],
  ['the analysis has a value that is not a number', async ({ analysisDir }, id) => {
    const file = join(analysisDir, `${id}.json`);
    await writeFile(file, (await readFile(file, 'utf8')).replace(/"loud":\[[^,]+,/, '"loud":[NaN,'));
  }, { loud: expect.stringMatching(/^0\d{47}$/) }],
  ['new curves of the stems say that the kicks are earlier', async ({ analysisDir }, id) => writeCurves(waveFile(analysisDir, id), { seconds: 95, kicks: -0.021 }), { grid: expect.objectContaining({ firstDownbeat: expect.closeTo(-0.001, 6) }), wave: expect.stringMatching(/^[0-9a-f]{8}$/) }],
  ['an older analysis stops before the end of the sound', async ({ analysisDir }, id) => {
    const file = join(analysisDir, `${id}.json`);
    const raw = JSON.parse(await readFile(file, 'utf8'));
    raw.bars.levels = Object.fromEntries(Object.entries<number[]>(raw.bars.levels).map(([lane, levels]) => [lane, levels.slice(0, 20)]));
    await writeFile(file, JSON.stringify(raw));
    writeCurves(waveFile(analysisDir, id), { seconds: 95 });
  }, { bars: 48, loud: expect.stringMatching(/^\d{8}9{8}\d{31}[1-9]$/), kick: expect.stringMatching(/^\d{20}[1-9]{28}$/) }],
  ['the track is not in the index', async ({ analysisDir }, id) => {
    const index = JSON.parse(await readFile(join(analysisDir, 'index.json'), 'utf8'));
    delete index[id];
    await writeFile(join(analysisDir, 'index.json'), JSON.stringify(index));
  }, null],
  ['a different program added the same file with a new id', async ({ analysisDir }, id) => {
    const index = JSON.parse(await readFile(join(analysisDir, 'index.json'), 'utf8'));
    await writeFile(join(analysisDir, 'index.json'), JSON.stringify({ fresh: index[id], ...index }));
  }, { bars: 48, tags: ['vocal'] }],
  ['the MP3 file is only in the cloud, and its name gives the title', async ({ music }) => {
    await writeFile(join(music, HOLD), '');
    await truncate(join(music, HOLD), 1_000_000);
  }, { missing: false, energy: null, title: 'Hold The Line (Extended Mix)' }],
  ['the index is gone, and the last known tracks stay', ({ analysisDir }) => rm(join(analysisDir, 'index.json')), { bars: 48 }],
];

test.each(changes)('after a change, %s', async (name, change, expected) => {
  const files = await prepareLibrary(join(FOLDER, name.replace(/\W+/g, '-')));
  const { library, sent } = open(files);
  await library.refresh();
  const { id } = byTitle(library.read(), 'Hold The Line')[0];
  await change(files, id);
  await library.refresh();
  expect(sent).toHaveLength(2);
  const after = library.read().tracks.find((t) => t.id === id);
  expect(new Set(library.read().tracks.map((t) => library.pathOf(t.id))).size).toBe(library.read().tracks.length);
  if (expected) expect(after).toMatchObject(expected);
  else expect(after).toBeUndefined();
});

test('without a change, a refresh and a new start keep the version, and tell nobody', async () => {
  const files = await prepareLibrary(join(FOLDER, 'same'));
  const first = open(files);
  await first.library.refresh();
  await first.library.refresh();
  expect(first.sent).toHaveLength(1);
  const second = open(files);
  await second.library.refresh();
  expect(second.library.read()).toEqual(first.library.read());
});

test('the library sees that another program changes a file', async () => {
  const files = await prepareLibrary(join(FOLDER, 'watch'));
  const { library, sent } = open(files);
  await library.refresh();
  await rm(join(files.analysisDir, 'map.json'));
  await expect.poll(() => sent.length, { timeout: 8000 }).toBe(2);
  expect(library.read().tracks[0].group).toBeNull();
});

test('Musicky works without an analysis folder, and explains an unknown track', async () => {
  const home = join(FOLDER, 'empty');
  await mkdir(home, { recursive: true });
  const { library } = open({ home, music: home, analysisDir: join(home, 'none'), virtualDjDir: join(home, 'none'), env: {} as TestLibrary['env'] });
  const server = Fastify();
  registerLibrary(server, library, library.refresh());
  expect((await server.inject('/api/library')).json()).toMatchObject({ tracks: [], groups: [], coverage: { tracks: 0 } });
  const unknown = await server.inject('/api/tracks/..%2F..%2Fsecret');
  expect([unknown.statusCode, unknown.json().message]).toEqual([404, 'This track is not in the library.']);
});
