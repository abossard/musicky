import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { chmod, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';
import Fastify from 'fastify';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { ask } from '../test/fixtures/ask';
import { noRealMusic, prepareLibrary, type TestLibrary } from '../test/fixtures/real-library';
import type { Track } from '../core/types';
import { createClips } from './clips';
import { createArtwork } from './artwork';
import { createCovers } from './covers';
import { openDatabase, type Database } from './database';
import { tagLength } from './id3';
import { createLibrary, type LibraryStore } from './library';
import { readCover } from './mp3';
import { registerMedia } from './media';
import { createOnline } from './online';
import { musicFolders } from './newFiles';
import { readRange } from './sendFile';
import { said } from '../core/said';
import { sendUserErrors } from './userError';

const FOLDER = join(import.meta.dirname, '../../.work/tests/media', String(process.pid));
const RATE = 44100;
const FRAME = 4;
const HEADER = 44;

test.each([
  ['bytes=0-', [0, 2 * 2 ** 20 - 1]],
  ['bytes=9000000-', [9_000_000, 9_999_999]],
  ['bytes=100-8000000', [100, 99 + 2 * 2 ** 20]],
])('one answer has at most 2 MB of a large file: %s', (range, [start, end]) => {
  expect(readRange(range, 10_000_000)).toEqual({ start, end });
});

test.each([
  ['only one folder', ['/Users/me/Music/House/a.mp3'], ['/Users/me/Music/House']],
  ['a folder for each month', ['/Users/me/In/01/a.mp3', '/Users/me/In/02/b.mp3', '/Users/me/In/02/old/c.mp3'], ['/Users/me/In']],
  ['two places at home', ['/Users/me/A/a.mp3', '/Users/me/B/b.mp3'], ['/Users/me/A', '/Users/me/B']],
  ['two disks', ['/Volumes/One/a.mp3', '/Volumes/Two/b.mp3'], ['/Volumes/One', '/Volumes/Two']],
])('music folders of %s', (_, tracks, folders) => expect(musicFolders(tracks, '/Users/me')).toEqual(folders));

describe.skipIf(noRealMusic())('with real music', () => {
  const server = Fastify();
  let files: TestLibrary;
  let db: Database;
  let library: LibraryStore;
  let track: Track;
  let music: Buffer;

  beforeAll(async () => {
    files = await prepareLibrary(FOLDER);
    db = openDatabase(join(files.home, 'musicky.db'));
    const config = { port: 0, production: false, home: files.home, analysisDir: files.analysisDir, virtualDjDir: files.virtualDjDir, pythonProject: '' };
    library = createLibrary(db, config, { send: () => {} });
    await library.refresh();
    sendUserErrors(server);
    registerMedia(server, library, config, createCovers(join(files.home, 'covers')), createArtwork(createOnline(db, config)));
    await server.listen({ port: 0, host: '127.0.0.1' });
    track = library.read().tracks[0];
    music = readFileSync(library.pathOf(track.id));
  }, 60_000);

  afterAll(async () => {
    await server.close();
    db.close();
    await rm(FOLDER, { recursive: true, force: true });
  });

  const url = (path: string) => `http://127.0.0.1:${(server.server.address() as AddressInfo).port}${path}`;
  const audio = () => url(`/api/tracks/${track.id}/audio`);
  const decode = async (file: string) => (await promisify(execFile)('ffmpeg', ['-v', 'error', '-i', file, '-ac', '2', '-ar', String(RATE), '-f', 's16le', '-'], { encoding: 'buffer', maxBuffer: 2 ** 28 })).stdout;

  test.each([
    ['no range', undefined, 200, () => [0, music.length]],
    ['the first bytes', 'bytes=0-99', 206, () => [0, 100]],
    ['from the middle', 'bytes=5000-', 206, () => [5000, music.length]],
    ['the last bytes', 'bytes=-128', 206, () => [music.length - 128, music.length]],
    ['more than the file has', 'bytes=100-99999999', 206, () => [100, music.length]],
    ['more last bytes than the file has', 'bytes=-99999999', 206, () => [0, music.length]],
    ['a unit that nobody knows', 'bars=1-2', 200, () => [0, music.length]],
  ])('audio with %s', async (_, range, status, part) => {
    const [from, end] = part();
    // One answer to a player has at most 2 MB.
    const to = status === 206 ? Math.min(end, from + 2 * 2 ** 20) : end;
    const response = await ask(audio(), { headers: range ? { range } : {} });
    expect(response.status).toBe(status);
    expect(response.headers.get('content-type')).toBe('audio/mpeg');
    expect(response.headers.get('content-range')).toBe(status === 206 ? `bytes ${from}-${to - 1}/${music.length}` : null);
    expect(Buffer.from(await response.arrayBuffer()).equals(music.subarray(from, to))).toBe(true);
  });

  test('audio after the end of the file, only the head, and a range of an older file', async () => {
    const after = await ask(audio(), { headers: { range: 'bytes=99999999-' } });
    expect([after.status, after.headers.get('content-range')]).toEqual([416, `bytes */${music.length}`]);
    const head = await ask(audio(), { method: 'HEAD' });
    expect([head.status, head.headers.get('content-length'), head.headers.get('accept-ranges')]).toEqual([200, String(music.length), 'bytes']);
    const old = await ask(audio(), { headers: { range: 'bytes=0-9', 'if-range': '"old"' } });
    expect([old.status, (await old.arrayBuffer()).byteLength]).toEqual([200, music.length]);
  });

  test('a player that goes away leaves no open file', async () => {
    const openFiles = () => readdirSync('/dev/fd').length;
    const before = openFiles();
    for (let i = 0; i < 20; i++) {
      const stop = new AbortController();
      const response = await ask(audio(), { signal: stop.signal });
      await response.body!.getReader().read();
      stop.abort();
    }
    await expect.poll(openFiles).toBeLessThan(before + 10);
  });

  test('an excerpt has the exact sound of the track, and the clicks are on the beats', async () => {
    const { firstDownbeat, period } = track.grid;
    const from = Number((firstDownbeat + 16 * 4 * period).toFixed(3));
    const get = async (more = '') => Buffer.from(await (await ask(url(`/api/tracks/${track.id}/clip?from=${from}&to=${from + 4}${more}`))).arrayBuffer());
    const clip = await get();
    const start = Math.round(from * RATE) * FRAME;
    expect(clip.length).toBe(HEADER + 4 * RATE * FRAME);
    expect(clip.subarray(HEADER).equals((await decode(library.pathOf(track.id))).subarray(start, start + 4 * RATE * FRAME))).toBe(true);

    /** What the clicks add at some places, in beats. */
    const added = async (more: string, places: number[]) => {
      const mixed = await get(`&clicks=1${more}`);
      const difference = (frame: number) => Math.abs(mixed.readInt16LE(HEADER + frame * FRAME) - clip.readInt16LE(HEADER + frame * FRAME) * 0.7);
      const loudest = (beat: number) => Math.max(...Array.from({ length: 300 }, (_, i) => difference(Math.round(beat * period * RATE) + i)));
      return places.map(loudest).map((level) => (level > 15000 ? 'strong' : level > 8000 ? 'click' : level < 2 ? 'nothing' : 'noise'));
    };
    expect(await added('', [0, 1, 2, 3, 4, 5, 0.5])).toEqual(['strong', 'click', 'click', 'click', 'strong', 'click', 'nothing']);
    expect(await added('&shift=1', [0, 1, 2, 3, 4, 5, 0.5])).toEqual(['click', 'strong', 'click', 'click', 'click', 'strong', 'nothing']);
  });

  test.each([
    ['from=0&to=121', 400],
    ['from=5&to=4', 400],
    ['from=-1&to=4', 400],
    ['from=x', 400],
    ['from=5000&to=5004', 400],
  ])('an excerpt with %s has a plain error', async (query, status) => {
    const response = await ask(url(`/api/tracks/${track.id}/clip?${query}`));
    expect([response.status, (await response.json()).message]).toEqual([status, expect.objectContaining({ say: expect.stringMatching(/^server_preview_/) })]);
  });

  test('the folder with the excerpts stays small, and the excerpt that is used stays', async () => {
    const folder = join(FOLDER, 'clips');
    const second = RATE * FRAME + HEADER;
    const clips = createClips(folder, 4 * second);
    const song = library.pathOf(track.id);
    const [first, , , other] = [await clips.get(song, 0, 1, null), await clips.get(song, 1, 2, null), await clips.get(song, 2, 3, null), await clips.get(song, 4, 5, null)];
    expect(await clips.get(song, 0, 1, null)).toBe(first);
    const last = await clips.get(song, 3, 4, null);
    const left = readdirSync(folder).map((name) => join(folder, name));
    expect(new Set(left)).toEqual(new Set([first, other, last]));
    expect(statSync(first).size).toBe(second);
  });

  test('a cover in each size, no cover, and a file that is gone', async () => {
    const cover = ({ id }: Track, query = '') => ask(url(`/api/tracks/${id}/cover${query}`));
    /** The size is in the first frame header of a JPEG file. */
    const width = (jpeg: Buffer) => jpeg.readUInt16BE(jpeg.findIndex((byte, i) => byte === 0xff && [0xc0, 0xc2].includes(jpeg[i + 1])) + 7);
    const pictures = await Promise.all(library.read().tracks.map(async (t) => ({ track: t, picture: await readCover(library.pathOf(t.id)) })));
    const [{ track: shown, picture: own }, { track: bare }, { track: gone }] = pictures.filter(({ track: t, picture }) => t !== track && picture?.mime === 'image/jpeg');
    const full = width(own!.data);
    for (const [query, pixels, cache] of [['', full, '3600'], ['?size=96', 96, '3600'], [`?size=192&v=${shown.cover}`, 192, 'immutable'], ['?size=97&v=old', full, '3600']] as const) {
      const picture = await cover(shown, query);
      expect([picture.status, picture.headers.get('content-type'), picture.headers.get('cache-control')]).toEqual([200, 'image/jpeg', expect.stringContaining(cache)]);
      expect(width(Buffer.from(await picture.arrayBuffer()))).toBe(pixels);
    }
    expect(readdirSync(join(files.home, 'covers')).toSorted()).toEqual([`${shown.cover}-192.jpg`, `${shown.cover}-96.jpg`]);
    const file = readFileSync(library.pathOf(bare.id));
    await writeFile(library.pathOf(bare.id), file.subarray(tagLength(file)));
    await rm(library.pathOf(gone.id));
    await library.refresh();
    expect((await cover(bare, '?size=96')).status).toBe(204);
    const answer = await cover(gone);
    expect([answer.status, (await answer.json()).message]).toEqual([404, said('server_file_missing', { name: gone.file })]);
  });

  test('new files beside the known tracks, without the copies that have a note', async () => {
    const found = async () => (await ask(url('/api/folders/new'))).json();
    expect(await found()).toEqual({ files: 0, folders: [] });
    const month = join(files.music, '2026-03/Club');
    await mkdir(month, { recursive: true });
    for (const name of ['Ålesund.mp3', 'copy.mp3', 'cover.jpg', '._x.mp3']) await writeFile(join(month, name), '');
    const { size, mtimeNs } = statSync(join(month, 'copy.mp3'), { bigint: true });
    await writeFile(join(files.analysisDir, 'file-notes.json'), JSON.stringify({ [join(month, 'copy.mp3')]: [Number(size), Number(mtimeNs), `${track.id}00`], [join(month, 'Ålesund.mp3')]: [0, 0, 'no analysis yet'] }));
    expect(await found()).toEqual({ files: 1, folders: [{ name: '2026-03/Club', path: month, files: 1 }] });
    const start = await (await ask(url('/api/folders'))).json();
    expect([start.path, start.fresh, start.all]).toEqual([files.music, 1, true]);

    const old = join(files.music, '2026-03/Old');
    await mkdir(join(old, 'Best'), { recursive: true });
    for (const name of ['a.mp3', 'b.mp3', 'Best/c.mp3']) await writeFile(join(old, name), '');
    const count = async (folders: string[], without: string[]) => (await ask(url('/api/folders/count'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ folders, without }) })).json();
    expect(await count([files.music], [])).toEqual({ [files.music]: 4 });
    expect(await count([files.music], [old])).toEqual({ [files.music]: 1 });
    expect(await count([files.music, join(old, 'Best')], [old])).toEqual({ [files.music]: 1, [join(old, 'Best')]: 1 });
    await rm(join(files.music, '2026-03'), { recursive: true });
  });

  test('the folder browser lists folders and explains problems', async () => {
    const root = join(FOLDER, 'browse');
    for (const name of ['Club 10', 'Club 9', '.hidden', 'Locked']) await mkdir(join(root, name), { recursive: true });
    await mkdir(join(root, 'Club 9', 'Inside'));
    for (const name of ['a.mp3', 'Club 9/b.MP3', 'Club 9/._b.mp3', 'Club 9/c.wav', 'Club 9/Inside/d.mp3']) await writeFile(join(root, name), '');
    await symlink(files.music, join(root, 'Link'));
    await chmod(join(root, 'Locked'), 0o000);
    const list = async (path: string) => (await ask(url(`/api/folders?path=${encodeURIComponent(path)}`))).json();
    const known = library.read().tracks.filter((t) => !t.missing).length;
    const folder = (name: string, mp3s: number, fresh = mp3s) => ({ name, path: join(root, name), mp3s, fresh, all: true });
    expect(await list(`${root}/`)).toEqual({
      path: root,
      parent: FOLDER,
      mp3s: known + 3,
      fresh: 3,
      all: true,
      folders: [folder('Club 9', 2), folder('Club 10', 0), folder('Link', known, 0), { ...folder('Locked', 0), closed: 'permission' }],
    });
    expect((await list('/')).parent).toBeNull();
    expect((await list(join(root, 'none'))).message).toEqual(said('server_folder_not_found', { name: 'none' }));
    expect((await list(join(root, 'a.mp3'))).message).toEqual(said('server_not_a_folder', { name: 'a.mp3' }));
    expect((await list(join(root, 'Locked'))).message).toEqual(said('server_folder_no_permission', { name: 'Locked' }));
    expect((await list('Music')).message).toEqual(said('server_full_path'));
  });
});
