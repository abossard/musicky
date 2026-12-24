import { mkdir, readFile, rename, rm, stat, truncate, utimes, writeFile } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import Fastify from 'fastify';
import { afterAll, expect, onTestFinished, test } from 'vitest';
import type { Label, ServerEvent, Track } from '../core/types';
import { noRealMusic, prepareLibrary, type TestLibrary } from '../test/fixtures/real-library';
import { audioHash } from './audioHash';
import { nameFolders } from './composeLibrary';
import { openDatabase } from './database';
import { hashOf } from './files';
import { makeHiddenTag } from './hiddenTag';
import { parseTag, tagLength } from './id3';
import { createLibrary, registerLibrary } from './library';
import { previewMp3, replaceTag } from './mp3';
import { createSessions } from './sessions';
import { readFileName } from './trackImport';
import { findSongs } from './virtualdjXml';
import { said } from '../core/said';
import { sendUserErrors } from './userError';

const FOLDER = join(import.meta.dirname, '../../.work/tests/library', String(process.pid));
afterAll(() => rm(FOLDER, { recursive: true, force: true }));

function open(files: TestLibrary) {
  const db = openDatabase(join(files.home, 'musicky.db'));
  onTestFinished(() => void db.close());
  const sent: ServerEvent[] = [];
  const config = { port: 0, production: false, home: files.home, analysisDir: files.analysisDir, virtualDjDir: files.virtualDjDir, pythonProject: '' };
  return { library: createLibrary(db, config, { send: (event) => sent.push(event) }), sent, db };
}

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

const readJson = async (...path: string[]) => JSON.parse(await readFile(join(...path), 'utf8'));
const count = (track: Track, label: Label) => track.sections.filter((s) => s.label === label).length;

test.skipIf(noRealMusic())('the first import knows all about the tracks', async () => {
  const files = await prepareLibrary(join(FOLDER, 'first'));
  const { library, sent } = open(files);
  const index = Object.keys(await readJson(files.analysisDir, 'index.json'));
  await writeFile(join(files.analysisDir, 'old.json'), JSON.stringify([index[1]]));
  await writeFile(join(files.analysisDir, 'speed.json'), JSON.stringify({ seconds: 35.4 }));
  await library.refresh();
  const { tracks, coverage, secondsForTrack, version } = library.read();
  const answers = new Set(Object.values<{ track: string }>(await readJson(files.analysisDir, 'rounds/answers.json')).map((a) => a.track));

  expect(sent).toEqual([{ type: 'library', version }]);
  expect(tracks.map((t) => t.id).toSorted()).toEqual(index.toSorted());
  expect([tracks.filter((t) => t.old).map((t) => t.id), secondsForTrack]).toEqual([[index[1]], 35.4]);
  const inVirtualDj = tracks.filter((t) => t.inVirtualDj);
  expect(coverage).toMatchObject({ tracks: index.length, missing: 0, candidates: { allin1: index.length }, withKey: index.length, withEnergy: index.length, inVirtualDj: inVirtualDj.length, withAnswers: answers.size, withWave: index.length });
  expect(new Set(tracks.map((t) => t.folder))).toEqual(new Set(tracks.map((t) => basename(dirname(library.pathOf(t.id))))));
  // A shop writes its name where the album is. That is not an album.
  expect(await readFile(join(files.virtualDjDir, 'database.xml'), 'utf8')).toContain('Album="@');
  expect(tracks.filter((t) => t.release?.album?.startsWith('@'))).toEqual([]);

  const track = tracks.find((t) => t.release?.album && t.release.label && t.release.isrc && t.cues > 1 && count(t, 'drop') > 1)!;
  const { grid, sections } = await readJson(files.analysisDir, 'final', `${track.id}.json`);
  expect(track).toMatchObject({ key: expect.stringMatching(/^\d+[AB]$/), genres: [expect.any(String)], cover: expect.stringMatching(/^[0-9a-f]{12}$/), missing: false, x: expect.any(Number) });
  expect(track.sections.map((s) => [s.label, s.start, s.confidence])).toEqual(sections.map((s: { label: string; start_bar: number; confidence: number }) => [s.label, s.start_bar, s.confidence === 50 ? null : s.confidence]));
  expect(track.sections.at(-1)!.end).toBe(track.bars);
  expect(track.grid.bpm).toBe(grid.bpm);
  expect(track.sound).toBe(audioHash(await readFile(library.pathOf(track.id))).slice(0, 16));
  for (const lane of ['loud', 'vocal', 'instruments', 'bass', 'kick'] as const) expect(track[lane]).toMatch(new RegExp(`^\\d{${track.bars}}$`));

  const detail = library.track(track.id);
  expect(detail.path).toBe(library.pathOf(track.id));
  expect(detail.lanes.vocal).toHaveLength(track.bars);
  expect(detail.events.filter((e) => e.kind === 'drop').map((e) => e.bar)).toContain(track.sections.find((s) => s.label === 'drop')!.start);
  expect(detail.virtualDjCues).toHaveLength(track.cues);
});

type Change = (files: TestLibrary, track: Track, path: string) => Promise<unknown>;
const changeJson = async (path: string, change: (content: never) => unknown) => writeFile(path, JSON.stringify(change((await readJson(path)) as never)));
const changes: [string, Change, (before: Track) => object | null][] = [
  ['the MP3 file is gone, and Musicky still knows its tag', (_, __, path) => rm(path), ({ artist, energy, tags }) => ({ missing: true, artist, energy, tags, sound: undefined })],
  ['the MP3 file has no tag, its name gives the title, and its sound is the same', async (_, __, path) => {
    const file = await readFile(path);
    await writeFile(path, file.subarray(tagLength(file)));
  }, ({ file, sound }) => ({ missing: false, energy: null, artist: readFileName(file).artist, title: readFileName(file).title, sound })],
  ['the person answers one more question', ({ analysisDir }, { id }) => changeJson(join(analysisDir, 'rounds/answers.json'), (all: Record<string, object>) => ({ ...all, last: { ...Object.values(all)[0], track: id } })), ({ answers }) => ({ answers: answers + 1 })],
  ['the map is gone', ({ analysisDir }) => rm(join(analysisDir, 'map.json')), () => ({ x: null, y: null })],
  ['VirtualDJ is gone', ({ virtualDjDir }) => rm(virtualDjDir, { recursive: true }), () => ({ inVirtualDj: false, cues: 0 })],
  ['the person writes words and stars in VirtualDJ, and they are not tags', async ({ virtualDjDir }, _, path) => {
    const file = join(virtualDjDir, 'database.xml');
    const text = await readFile(file, 'utf8');
    const { from, to } = findSongs(text).find((song) => song.path === path)!;
    const song = text.slice(from, to).replace('<Tags', '$& User1="#new_word" Stars="4"').replace('<Infos', '$& PlayCount="7"');
    await writeFile(file, text.slice(0, from) + song + text.slice(to));
  }, ({ tags }) => ({ tags, virtualDj: { words: ['new word'], stars: 4, plays: 7 } })],
  ['VirtualDJ is in the middle of a save, and its last songs stay', async ({ virtualDjDir }) => {
    const file = join(virtualDjDir, 'database.xml');
    const text = await readFile(file, 'utf8');
    await writeFile(file, text.slice(0, text.lastIndexOf('</Song>')));
  }, ({ cues }) => ({ inVirtualDj: true, cues })],
  ['the analysis file is damaged, and the last good state stays', ({ analysisDir }, { id }) => writeFile(join(analysisDir, 'final', `${id}.json`), '{"grid":'), ({ bars, title }) => ({ bars, title })],
  ['the analysis has a value that is not a number, and the curves give this bar', async ({ analysisDir }, { id }) => {
    const file = join(analysisDir, `${id}.json`);
    await writeFile(file, (await readFile(file, 'utf8')).replace(/"loud":\s*\[[^,]+,/, '"loud":[NaN,'));
  }, ({ loud }) => ({ loud: expect.stringMatching(new RegExp(`^\\d${loud.slice(1)}$`)) })],
  ['new curves of the stems say that the kicks are 10 ms earlier', async ({ analysisDir }, { id }) => {
    const file = join(analysisDir, 'waves', `${id}.bin`);
    const curves = await readFile(file);
    curves.writeInt16LE(curves.readInt16LE(12) - 100, 12);
    await writeFile(file, curves);
  }, ({ grid, wave }) => ({ grid: { ...grid, firstDownbeat: expect.closeTo(grid.firstDownbeat - 0.01, 6) }, wave: expect.not.stringMatching(wave!) })],
  ['an older analysis stops before the end of the sound, and the curves give the other bars', ({ analysisDir }, { id }) =>
    changeJson(join(analysisDir, `${id}.json`), (raw: { bars: { levels: Record<string, number[]> } }) => ({ ...raw, bars: { ...raw.bars, levels: Object.fromEntries(Object.entries(raw.bars.levels).map(([lane, levels]) => [lane, levels.slice(0, 20)])) } })),
  ({ bars, loud }) => ({ bars, loud: expect.stringMatching(new RegExp(`^${loud.slice(0, 20)}\\d{${bars - 20}}$`)) })],
  ['the track is not in the index', ({ analysisDir }, { id }) => changeJson(join(analysisDir, 'index.json'), (index: Record<string, unknown>) => Object.fromEntries(Object.entries(index).filter(([key]) => key !== id))), () => null],
  ['a different program added the same file with a new id', ({ analysisDir }, { id }) => changeJson(join(analysisDir, 'index.json'), (index: Record<string, unknown>) => ({ fresh: index[id], ...index })), ({ bars, tags }) => ({ bars, tags })],
  ['the MP3 file has a tag with an accent as two codes, and the list of the person has it one time', async ({ home }, { id }, path) => {
    const db = openDatabase(join(home, 'musicky.db'));
    const sessions = createSessions(db);
    const session = sessions.create('Words');
    sessions.act(session.id, { type: 'tag', ids: [id], tag: 'Caf\u00e9', on: true, before: { [id]: [] } }, session.step);
    db.close();
    const { before } = await previewMp3(path, {});
    await replaceTag(path, hashOf(before), parseTag(before).change({ comment: '#Cafe\u0301' }));
  }, () => ({ tags: ['Caf\u00e9'] })],
  ['the MP3 file is only in the cloud, and its name gives the title', async (_, __, path) => {
    await writeFile(path, '');
    await truncate(path, 1_000_000);
  }, ({ file }) => ({ missing: false, energy: null, title: readFileName(file).title, sound: undefined })],
  ['the index is gone, and the last known tracks stay', ({ analysisDir }) => rm(join(analysisDir, 'index.json')), ({ bars }) => ({ bars })],
];

test.skipIf(noRealMusic()).each(changes)('after a change, %s', async (name, change, expected) => {
  const files = await prepareLibrary(join(FOLDER, name.replace(/\W+/g, '-')));
  const { library, sent } = open(files);
  await library.refresh();
  const before = library.read().tracks.find((t) => t.cues > 1 && t.release?.isrc && t.sections.length > 3 && Math.abs(t.grid.bpm - t.virtualDjGrid!.bpm) < 0.1)!;
  await change(files, before, library.pathOf(before.id));
  await library.refresh();
  expect(sent).toHaveLength(2);
  const after = library.read().tracks.find((t) => t.id === before.id);
  expect(new Set(library.read().tracks.map((t) => library.pathOf(t.id))).size).toBe(library.read().tracks.length);
  const wanted = expected(before);
  if (wanted) expect(after).toMatchObject(wanted);
  else expect(after).toBeUndefined();
});

test.skipIf(noRealMusic())('without a change, a refresh and a new start keep the version, and tell nobody', async () => {
  const files = await prepareLibrary(join(FOLDER, 'same'));
  const first = open(files);
  await first.library.refresh();
  await first.library.refresh();
  expect(first.sent).toHaveLength(1);
  const second = open(files);
  await second.library.refresh();
  expect(second.library.read()).toEqual(first.library.read());
});

test.skipIf(noRealMusic())('a new version that starts without the music drive keeps all data, and reads the files when the drive is back', async () => {
  const files = await prepareLibrary(join(FOLDER, 'drive'));
  const first = open(files);
  await first.library.refresh();
  const { tracks } = first.library.read();
  const paths = tracks.map((t) => first.library.pathOf(t.id));
  first.db.prepare("UPDATE tracks SET stamp = '1' || substr(stamp, instr(stamp, ' '))").run();
  for (const path of paths) await rename(path, `${path}.away`);
  const second = open(files);
  await second.library.refresh();
  expect(second.library.read().tracks).toEqual(tracks.map((t) => ({ ...t, missing: true, sound: undefined })));
  for (const path of paths) await rename(`${path}.away`, path);
  await second.library.refresh();
  expect(second.library.read().tracks).toEqual(tracks);
  expect(second.db.prepare("SELECT count(*) AS old FROM tracks WHERE stamp LIKE '1 %'").get()).toEqual({ old: 0 });
});

test.skipIf(noRealMusic())('new import rules keep what Musicky knows about a file that is only in the cloud', async () => {
  const files = await prepareLibrary(join(FOLDER, 'rules-cloud'));
  const first = open(files);
  await first.library.refresh();
  const path = first.library.pathOf(first.library.read().tracks[0].id);
  await utimes(path, 1000, 1000);
  await first.library.refresh();
  const [before] = first.library.read().tracks;
  first.db.prepare("UPDATE tracks SET stamp = '1' || substr(stamp, instr(stamp, ' '))").run();
  const { size } = await stat(path);
  await truncate(path, 0);
  await truncate(path, size);
  await utimes(path, 1000, 1000);
  const second = open(files);
  await second.library.refresh();
  expect(second.library.read().tracks[0]).toEqual({ ...before, sound: undefined });
});

test.skipIf(noRealMusic()).each<[string, boolean]>([
  ['the same sound', true],
  ['a different sound', false],
])('a hidden tag that was written for %s belongs to the track: %s', async (name, isSame) => {
  const files = await prepareLibrary(join(FOLDER, name.replace(/\W+/g, '-')));
  const { library } = open(files);
  await library.refresh();
  const track = library.read().tracks[0];
  const path = library.pathOf(track.id);
  const hidden = makeHiddenTag({ source: { ...track, sound: isSame ? track.sound : 'other' }, final: { bars: { energy: [], ramp: [] } }, events: [], track, edit: undefined, links: [], phase: '' }, 'now');
  const { before, after } = await previewMp3(path, { hidden });
  await replaceTag(path, hashOf(before), after);
  await library.refresh();
  expect(library.track(track.id).hiddenTag != null).toBe(isSame);
});

test.skipIf(noRealMusic()).each<[string, boolean]>([
  ['a different track of this library', false],
  ['a track of a different library', true],
])('the links in a hidden tag that names %s are offered: %s', async (name, isOffered) => {
  const files = await prepareLibrary(join(FOLDER, name.replace(/\W+/g, '-')));
  const { library, sent } = open(files);
  await library.refresh();
  const [track, other, to] = library.read().tracks;
  const path = library.pathOf(track.id);
  const link = { from: other.id, to: to.id, out: null, in: null, rating: 2 as const, note: '' };
  const source = { ...track, id: isOffered ? 'feedfeedfeedfeed' : other.id };
  const hidden = makeHiddenTag({ source, final: { bars: { energy: [], ramp: [] } }, events: [], track: source, edit: undefined, links: [link], phase: '' }, 'now');
  const { before, after } = await previewMp3(path, { hidden });
  await replaceTag(path, hashOf(before), after);
  await library.refresh();
  expect(sent.some((event) => event.type === 'person' && 'offers' in event.patch!)).toBe(isOffered);
});

test.skipIf(noRealMusic())('the library sees that another program changes a file', async () => {
  const files = await prepareLibrary(join(FOLDER, 'watch'));
  const { library, sent } = open(files);
  await library.refresh();
  await rm(join(files.analysisDir, 'map.json'));
  await expect.poll(() => sent.length, { timeout: 8000 }).toBe(2);
  expect(library.read().tracks[0].x).toBeNull();
});

test('Musicky works without an analysis folder, and explains an unknown track', async () => {
  const home = join(FOLDER, 'empty');
  await mkdir(home, { recursive: true });
  const { library } = open({ home, music: home, analysisDir: join(home, 'none'), virtualDjDir: join(home, 'none'), env: {} as TestLibrary['env'] });
  const server = Fastify();
  sendUserErrors(server);
  registerLibrary(server, library, library.refresh());
  expect((await server.inject('/api/library')).json()).toMatchObject({ tracks: [], coverage: { tracks: 0 } });
  const unknown = await server.inject('/api/tracks/..%2F..%2Fsecret');
  expect([unknown.statusCode, unknown.json().message]).toEqual([404, said('server_track_unknown')]);
});
