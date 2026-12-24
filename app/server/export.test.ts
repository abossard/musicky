import { execFileSync } from 'node:child_process';
import { appendFileSync, chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, truncateSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterAll, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { said } from '../core/said';
import { changeGrid, changeSections, withEdit, type TrackEdit } from '../core/edits';
import { linkId, newLink } from '../core/graph';
import type { ExportTargets, Track } from '../core/types';
import { noRealMusic, prepareLibrary } from '../test/fixtures/real-library';
import { openDatabase } from './database';
import { createExporter } from './export';
import { hashOf } from './files';
import { parseTag } from './id3';
import { createLibrary } from './library';
import { previewMp3, readMp3Info, replaceTag } from './mp3';
import { createSessions } from './sessions';
import { readCollection } from './virtualdj';

const virtualDj = vi.hoisted(() => ({ open: false }));
vi.mock('./virtualdj', async (original) => ({ ...(await original<typeof import('./virtualdj')>()), isVirtualDjOpen: async () => virtualDj.open }));
beforeEach(() => void (virtualDj.open = false));

const FOLDER = join(import.meta.dirname, '../../.work/tests/export', String(process.pid));
afterAll(() => rmSync(FOLDER, { recursive: true, force: true }));

const ALL: ExportTargets = { hidden: true, visible: true, cues: true, list: true };
const ONLY_MP3 = { ...ALL, cues: false, list: false };
const isSteady = (t: Track) => t.virtualDjGrid != null && Math.abs(t.virtualDjGrid.bpm - t.grid.bpm) < 0.1;
/** In the set: with many cues of the person, with one cue, and not in VirtualDJ. */
const CHOICE: ((track: Track) => boolean)[] = [(t) => t.cues > 3 && isSteady(t), (t) => t.cues === 1 && isSteady(t), (t) => !t.inVirtualDj];

/** A server without HTTP, and a session with three tracks in its set. */
async function start(name: string, targets = ALL, session = 'Night: one/two') {
  const files = await prepareLibrary(join(FOLDER, name));
  const lists = join(files.virtualDjDir, 'MyLists');
  writeFileSync(join(lists, 'order'), 'Friday warmup\n');
  writeFileSync(join(lists, 'Friday warmup.vdjfolder'), '<?xml version="1.0" encoding="UTF-8"?>\r\n<VirtualFolder noDuplicates="no">\r\n</VirtualFolder>\r\n');
  const db = openDatabase(join(files.home, 'musicky.db'));
  onTestFinished(() => void db.close());
  const config = { port: 0, production: false, pythonProject: '', ...files };
  const library = createLibrary(db, config, { send: () => {} });
  await library.refresh();
  const sessions = createSessions(db);
  const tracks = CHOICE.map((fits) => library.read().tracks.find(fits)!);
  const { id } = sessions.create(session);
  const act = (action: Parameters<typeof sessions.act>[1]) => sessions.act(id, action, sessions.get(id).step);
  act({ type: 'add', ids: tracks.map((t) => t.id), phase: 'peak' });
  act({ type: 'tag', ids: [tracks[0].id], tag: 'deep house', on: true, before: { [tracks[0].id]: tracks[0].tags } });
  act({ type: 'targets', targets });
  const open = () => createExporter(db, config, library, sessions);
  const database = join(files.virtualDjDir, 'database.xml');
  return { ...files, database, db, id, act, tracks, library, sessions, open, exporter: open(), paths: tracks.map((t) => library.pathOf(t.id)) };
}

/** A path as VirtualDJ writes it. */
const inXml = (path: string) => path.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
/** VirtualDJ or the person changes one song in the file of VirtualDJ. */
function changeSong(database: string, path: string, change: (song: string) => string) {
  const text = readFileSync(database, 'utf8');
  const from = text.indexOf(` <Song FilePath="${inXml(path)}"`);
  const to = text.indexOf('\n', text.indexOf('</Song>', from)) + 1;
  writeFileSync(database, text.slice(0, from) + change(text.slice(from, to)) + text.slice(to));
}
const position = (place: number) => said('server_position', { position: place });
const newCues = ({ sections }: Track, more = 0) => said('server_new_cues', { count: Math.min(8, sections.length + more) });

/** Each file below these folders with the hash of its bytes. */
const look = (...folders: string[]) =>
  Object.fromEntries(
    folders.flatMap((folder) =>
      readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => [join(e.parentPath, e.name), hashOf(readFileSync(join(e.parentPath, e.name)))]),
    ),
  );

describe.skipIf(noRealMusic())('with real music', () => {
  test('an export writes the tags, the cues and the list, and undo gives all files back', async () => {
    const { id, tracks, paths, library, exporter, music, database, virtualDjDir } = await start('all');
    const old = readCollection(virtualDjDir).get(paths[0])!.cues;
    const before = look(music, virtualDjDir);
    const linesBefore = readFileSync(database, 'utf8').split('\r\n');

    const plan = await exporter.plan(id);
    expect(plan).toMatchObject({ list: 'Night one two', virtualDj: 'closed' });
    expect(plan.changes.map((c) => [c.mp3, c.virtualDj])).toEqual([
      [[said('server_analysis'), '#peak #deep_house'], [position(1), newCues(tracks[0])]],
      [[said('server_analysis'), '#peak'], [position(2), newCues(tracks[1])]],
      [[said('server_analysis'), '#peak'], [position(3), newCues(tracks[2]), said('server_new_in_collection')]],
    ]);
    expect(look(music, virtualDjDir)).toEqual(before);

    // A plan of a second window during a write or an undo does not look at the files again: each window would ask for a plan again.
    const refresh = vi.spyOn(library, 'refresh');
    const writing = exporter.run(id);
    await exporter.plan(id);
    const run = await writing;
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(run).toMatchObject({ state: { is: 'done', written: 3, failed: [] }, list: 'Night one two', more: null });
    const info = await readMp3Info(paths[0]);
    expect(info).toMatchObject({ tags: ['deep house'], hidden: { id: tracks[0].id, phase: 'peak', sections: tracks[0].sections, grid: tracks[0].grid } });
    expect(library.read().tracks.find((t) => t.id === tracks[0].id)).toMatchObject({ tags: ['deep house'], cues: old.length + Math.min(8, tracks[0].sections.length) });

    const linesAfter = readFileSync(database, 'utf8').split('\r\n');
    const changedLines = linesBefore.filter((line) => !linesAfter.includes(line));
    // Only the size of a file changes there. A tag with enough free space keeps the size.
    for (const line of changedLines) expect(paths.map((path) => ` <Song FilePath="${inXml(path)}"`)).toContain(line.slice(0, line.indexOf(' FileSize=')));
    const list = readFileSync(join(virtualDjDir, 'MyLists/Night one two.vdjfolder'), 'utf8');
    for (const path of paths) {
      expect(linesAfter.find((line) => line.includes(`FilePath="${inXml(path)}"`))).toContain(`FileSize="${statSync(path).size}"`);
      expect(list).toContain(`path="${inXml(path)}" size="${statSync(path).size}"`);
    }
    const last = Math.max(...old.map((c) => c.number!));
    expect(readCollection(virtualDjDir).get(paths[0])!.cues.map((c) => c.number)).toEqual([...old.map((c) => c.number), ...tracks[0].sections.slice(0, 8).map((_, i) => last + 1 + i)]);
    expect(readFileSync(join(virtualDjDir, 'MyLists/order'), 'utf8')).toBe('Friday warmup\nNight one two\n');
    const changed = Object.entries(look(music, virtualDjDir)).filter(([path, hash]) => before[path] !== hash).map(([path]) => path);
    expect(changed.toSorted()).toEqual([...paths, database, join(virtualDjDir, 'MyLists/order'), join(virtualDjDir, 'MyLists/Night one two.vdjfolder')].toSorted());

    refresh.mockClear();
    const undoing = exporter.undo(run.id);
    await exporter.plan(id);
    await expect(undoing).resolves.toMatchObject({ state: { is: 'undone', failed: [] } });
    expect(refresh).toHaveBeenCalledTimes(1);
    await exporter.plan(id);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(look(music, virtualDjDir)).toEqual(before);
    await expect(exporter.undo(run.id)).rejects.toThrow('server_already_undone');
    expect(exporter.runs()).toMatchObject([{ id: run.id, state: { is: 'undone', written: 3 }, canUndo: false }]);
  });

  test('the decisions of the person go to VirtualDJ and travel in the files to a different library, and undo takes only them out', async () => {
    const { id, act, tracks, paths, exporter, sessions, home, analysisDir, virtualDjDir, database, music } = await start('person', { ...ALL, grids: true });
    const [first, second, third] = tracks;
    const before = look(music, virtualDjDir);
    const gridIn = (path: string) => readCollection(virtualDjDir).get(path)!.grid!;
    // A beat grid that came from VirtualDJ, and one that the person moved by one beat.
    const old = paths.slice(0, 2).map(gridIn);
    const asGrid = ({ period, phase }: (typeof old)[number], beats: number) => ({ bpm: 60 / period, period, firstDownbeat: phase + beats * period });
    const same: TrackEdit['grid'] = { source: 'virtualdj', ...asGrid(old[0], 40) };
    const moved: TrackEdit['grid'] = { source: 'person', ...asGrid(old[1], 1) };
    const sections = changeSections(first, { type: 'split', bar: 2, label: 'breakdown' });
    const edits = { [first.id]: { grid: same, sections }, [second.id]: { grid: moved }, [third.id]: { grid: changeGrid(third.grid, { beats: 0 }) } };
    const link = { ...newLink(first.id, second.id), rating: 3 as const, out: 40.5, note: 'on the voice' };
    act({ type: 'edit', edits });
    act({ type: 'link', link });
    act({ type: 'aside', ids: [first.id], aside: true });

    const plan = await exporter.plan(id);
    expect(plan).toMatchObject({ list: 'Night one two', more: 'Night one two, crate' });
    expect(plan.changes.map((c) => [c.id, c.aside, c.mp3, c.virtualDj, c.gridStays])).toEqual([
      [second.id, undefined, [said('server_grid_edited'), said('server_analysis'), '#peak'], [said('server_grid_change', { change: said('core_list', { items: [said('core_bar_one_later', { count: 1 })] }) }), position(1), newCues(second)], undefined],
      [third.id, undefined, [said('server_grid_confirmed'), said('server_analysis'), '#peak'], [position(2), newCues(third), said('server_new_in_collection')], said('server_grid_stays')],
      [first.id, true, [said('server_sections_edited', { count: 1 }), said('server_grid_from_virtualdj'), said('server_links', { count: 1 }), said('server_analysis'), '#peak #deep_house'], [position(1), newCues(first, 1)], undefined],
    ]);
    const run = await exporter.run(id);
    expect(run).toMatchObject({ state: { is: 'done', written: 3, failed: [] }, more: 'Night one two, crate' });
    expect((await exporter.plan(id)).changes.map((c) => [c.mp3, c.virtualDj, c.upToDate])).toEqual(paths.map(() => [[], [], true]));
    expect([gridIn(paths[0]), gridIn(paths[1]).phase]).toEqual([old[0], expect.closeTo(old[1].phase + old[1].period, 5)]);
    const listed = (name: string) => [...readFileSync(join(virtualDjDir, `MyLists/${name}.vdjfolder`), 'utf8').matchAll(/ path="([^"]*)"/g)].map(([, path]) => path);
    expect([listed('Night one two'), listed('Night one two, crate')]).toEqual([[paths[1], paths[2]].map(inXml), [inXml(paths[0])]]);

    // A new Musicky with the same files, as on a different computer.
    const db = openDatabase(join(home, 'other.db'));
    onTestFinished(() => void db.close());
    const send = vi.fn();
    const library = createLibrary(db, { port: 0, production: false, pythonProject: '', home, analysisDir, virtualDjDir }, { send });
    await library.refresh();
    const other = createSessions(db);
    const { person } = other.person();
    expect(tracks.map((t) => withEdit(t, person.edits[t.id]))).toEqual(tracks.map((t) => withEdit(t, sessions.person().person.edits[t.id])));
    expect([person.links, person.offers]).toEqual([{}, { [linkId(first.id, second.id)]: link }]);
    expect(send).toHaveBeenCalledWith(expect.objectContaining({ type: 'person' }));
    // The original that the person brings back there stays, also when the file changes again.
    const { id: night } = other.create('Other');
    other.act(night, { type: 'edit', edits: { [first.id]: null } }, 0);
    const { before: tag, after } = await previewMp3(paths[0], { tags: ['peak', 'other'] });
    await replaceTag(paths[0], hashOf(tag), after);
    await library.refresh();
    expect(Object.keys(other.person().person.edits).toSorted()).toEqual([second.id, third.id].toSorted());
    await replaceTag(paths[0], hashOf(after), tag);

    // VirtualDJ saves its file after the export. Only the work of Musicky goes away.
    const played = (song: string) => song.replace('<Infos ', '<Infos Seen="now" ');
    changeSong(database, paths[0], played);
    await expect(exporter.undo(run.id)).resolves.toMatchObject({ state: { is: 'undone', failed: [] } });
    changeSong(database, paths[0], (song) => song.replace(' Seen="now"', ''));
    changeSong(database, paths[2], () => '');
    expect(look(music, virtualDjDir)).toEqual(before);
  });

  test('a second export writes only what changed, and it replaces only the cues of Musicky', async () => {
    const { id, act, tracks, paths, exporter, music, virtualDjDir, database, sessions } = await start('second');
    const old = readCollection(virtualDjDir).get(paths[0])!.cues.map((c) => c.name);
    await exporter.run(id);
    const first = look(music, virtualDjDir);
    expect((await exporter.plan(id)).changes.map((c) => [c.mp3, c.virtualDj, c.upToDate])).toEqual(paths.map(() => [[], [], true]));
    await expect(exporter.run(id)).rejects.toThrow('server_up_to_date');

    // The person adds a cue, and removes one of Musicky.
    const mine = '  <Poi Name="Mine" Pos="9.5" Num="40" Color="4291559424" Type="cue" />\r\n';
    changeSong(database, paths[0], (song) => song.replace(/ {2}<Poi Name="Drop 1"[^\n]*\n/, mine));
    act({ type: 'remove', ids: [tracks[2].id] });
    act({ type: 'phase', ids: [tracks[1].id], phase: 'release' });
    expect((await exporter.plan(id)).changes.map((c) => c.virtualDj)).toEqual([[newCues(tracks[0])], [position(2)]]);
    await exporter.run(id);

    const { cues } = readCollection(virtualDjDir).get(paths[0])!;
    expect(cues.map((c) => c.name)).toEqual([...old, 'Mine', ...tracks[0].sections.slice(0, 8).map(() => expect.stringMatching(/^(Intro|Outro|\w+ \d)$/))]);
    expect(cues[old.length + 1].number).toBe(41);
    expect((await readMp3Info(paths[1])).tags).toEqual((await readMp3Info(paths[1])).hidden!.tags);
    expect(look(music)[paths[0]]).toBe(first[paths[0]]);

    const other = sessions.create('Friday warmup', id);
    expect((await exporter.plan(other.id)).list).toBe('Friday warmup 2');

    // The list belongs to the person after a change in VirtualDJ.
    const list = join(virtualDjDir, 'MyLists/Night one two.vdjfolder');
    expect((await exporter.plan(id)).list).toBe('Night one two');
    writeFileSync(list, readFileSync(list, 'utf8').replace(/\t<song [^\n]*\n/, ''));
    expect((await exporter.plan(id)).list).toBe('Night one two 2');

    expect(exporter.runs().map((run) => run.canUndo)).toEqual([true, false]);
    await expect(exporter.undo(1)).rejects.toThrow('server_undo_newer_first');
    sessions.delete(id);
    await expect(exporter.undo(2)).resolves.toMatchObject({ canUndo: true, state: { is: 'undone', failed: [{ id: 'VirtualDJ', reason: said('server_list_edited_after_export', { name: 'Night one two.vdjfolder' }) }] } });
    expect(exporter.runs().map((run) => run.canUndo)).toEqual([true, true]);
  });

  test('one bad file does not stop the others, and undo does not touch a file that changed later', async () => {
    const { id, tracks, paths, exporter, home, music, virtualDjDir, database } = await start('bad');
    const old = readCollection(virtualDjDir).get(paths[0])!.cues;
    rmSync(paths[1]);
    const before = look(music, virtualDjDir);
    expect((await exporter.plan(id)).changes[1]).toMatchObject({ blocked: said('server_file_not_found'), upToDate: false, virtualDj: [] });
    const listDuringWrite = vi.waitUntil(() => existsSync(join(home, 'backups')), { interval: 1 }).then(() => exporter.runs());
    expect(await Promise.allSettled([exporter.run(id), exporter.run(id), listDuringWrite])).toMatchObject([
      { value: { state: { is: 'done', written: 2, failed: [{ id: tracks[1].id, reason: said('server_file_not_found') }] } } },
      { reason: { statusCode: 409 } },
      { value: [] },
    ]);

    // The song without its file keeps its place in the list.
    const list = readFileSync(join(virtualDjDir, 'MyLists/Night one two.vdjfolder'), 'utf8');
    const places = paths.map((path) => list.indexOf(inXml(path)));
    expect(places.every((place, i) => place > (places[i - 1] ?? 0))).toBe(true);

    // After the export, a different program changes a tag, macOS locks a file, and VirtualDJ saves its files.
    const { before: tag, after } = await previewMp3(paths[0], { tags: ['other'] });
    await replaceTag(paths[0], hashOf(tag), after);
    const later = hashOf(readFileSync(paths[0]));
    chmodSync(dirname(paths[2]), 0o555);
    onTestFinished(() => chmodSync(dirname(paths[2]), 0o755));
    const order = join(virtualDjDir, 'MyLists/order');
    appendFileSync(order, 'New list\n');
    changeSong(database, paths[0], (song) => song.replace('<Infos ', '<Infos Seen="now" '));

    const changed = { id: tracks[0].id, reason: said('server_file_edited_after_export') };
    expect(await exporter.undo(1)).toMatchObject({ canUndo: true, state: { is: 'undone', failed: expect.arrayContaining([changed, { id: tracks[2].id, reason: said('server_no_copy') }]) } });
    chmodSync(dirname(paths[2]), 0o755);
    expect(await exporter.undo(1)).toMatchObject({ state: { is: 'undone', failed: [changed] } });
    const now = look(music, virtualDjDir);
    expect(now).toEqual({ ...before, [paths[0]]: later, [order]: now[order], [database]: now[database] });
    expect(readFileSync(order, 'utf8')).toBe('Friday warmup\nNew list\n');
    expect(readFileSync(database, 'utf8')).toContain('Seen="now"');
    const songs = readCollection(virtualDjDir);
    expect([0, 2].map((i) => songs.get(paths[i])!.cues)).toEqual([old, []]);
  });

  test('the plan names each file that Musicky cannot write', async () => {
    const { id, paths, exporter } = await start('blocked');
    chmodSync(paths[0], 0o444);
    execFileSync('chflags', ['uchg', paths[1]]);
    onTestFinished(() => void execFileSync('chflags', ['nouchg', paths[1]]));
    // A file that is only in the cloud has a size and no blocks on the disk.
    writeFileSync(paths[2], '');
    truncateSync(paths[2], 1_000_000);
    const locked = said('server_file_not_editable');
    expect((await exporter.plan(id)).changes.map((c) => c.blocked)).toEqual([locked, locked, said('server_file_in_cloud')]);
    await expect(exporter.run(id)).resolves.toMatchObject({ state: { is: 'done', written: 0, failed: [{}, {}, {}] }, canUndo: false });
  });

  test('a new start removes what a crash left and the old backups, and the stopped write can go back', async () => {
    const { id, db, home, music, virtualDjDir, paths, exporter, open } = await start('crash');
    const before = look(music, virtualDjDir);
    await exporter.run(id);
    db.prepare(`UPDATE export_runs SET state = '{"is":"writing"}'`).run();
    writeFileSync(join(dirname(paths[0]), `.musicky-${hashOf(Buffer.from(paths[0])).slice(0, 16)}.tmp`), 'half');
    const backup = join(home, 'backups/old');
    mkdirSync(backup);
    const old = db.prepare(`INSERT INTO export_runs (id, at, list, state, backup) VALUES (?, '2020-01-01T00:00:00.000Z', '', '{"is":"undone","written":1,"failed":[]}', ?)`);
    for (let i = 1; i <= 30; i++) old.run(-i, backup);

    const again = open();
    await again.idle();
    expect(again.runs()).toHaveLength(30);
    expect(existsSync(backup)).toBe(false);
    expect(again.runs()[0]).toMatchObject({ state: { is: 'failed' }, canUndo: true });
    await again.undo(1);
    expect(look(music, virtualDjDir)).toEqual(before);
  });

  test('when VirtualDJ is open, an export writes only to the MP3 files', async () => {
    const { id, act, exporter, virtualDjDir, music } = await start('open');
    const before = look(music, virtualDjDir);
    virtualDj.open = true;
    expect((await exporter.plan(id)).virtualDj).toBe('open');
    await expect(exporter.run(id)).rejects.toMatchObject({ statusCode: 409, said: said('server_close_virtualdj') });
    expect(look(music, virtualDjDir)).toEqual(before);

    act({ type: 'targets', targets: ONLY_MP3 });
    expect(await exporter.run(id)).toMatchObject({ state: { is: 'done', written: 3, failed: [] } });
    expect(look(virtualDjDir)).toEqual(Object.fromEntries(Object.entries(before).filter(([path]) => path.startsWith(virtualDjDir))));
    await expect(exporter.undo(1)).resolves.toMatchObject({ state: { is: 'undone', failed: [] } });
    expect(look(music, virtualDjDir)).toEqual(before);
  });

  test('a song that left the set keeps its phase, and only its comment and its hidden tag change', async () => {
    const { id, act, tracks, paths, library, exporter, music, database, virtualDjDir } = await start('outside');
    const commentOf = async (path: string) => parseTag((await previewMp3(path, {})).before).comment();
    const { before: tag } = await previewMp3(paths[0], {});
    await replaceTag(paths[0], hashOf(tag), parseTag(tag).change({ comment: 'Shop words' }));
    await library.refresh();
    await exporter.run(id);
    expect(await commentOf(paths[0])).toBe('Shop words #peak #deep_house');

    // A tag this long does not fit into the space of the old one, so the file gets a new size.
    const long = 'x'.repeat(20_000);
    const shown = () => ({ [tracks[0].id]: [...tracks[0].tags, 'deep house'] });
    act({ type: 'remove', ids: [tracks[0].id] });
    act({ type: 'tag', ids: [tracks[0].id], tag: long, on: true, before: shown() });
    act({ type: 'tag', ids: [tracks[0].id], tag: 'peak', on: true, before: {} });
    const before = look(music, virtualDjDir);
    const size = statSync(paths[0]).size;
    const collection = readFileSync(database, 'utf8');
    const route = readFileSync(join(virtualDjDir, 'MyLists/Night one two.vdjfolder'), 'utf8');
    const plan = await exporter.plan(id);
    expect(plan.outside).toMatchObject([{ id: tracks[0].id, virtualDj: [], blocked: null, upToDate: false }]);
    expect(plan.changes.map((c) => c.id)).toEqual([tracks[1].id, tracks[2].id]);

    act({ type: 'targets', targets: { ...ALL, outside: false } });
    expect((await exporter.plan(id)).outside).toEqual([]);
    act({ type: 'targets', targets: ALL });
    expect(look(music, virtualDjDir)).toEqual(before);

    await expect(exporter.run(id)).resolves.toMatchObject({ state: { is: 'done', failed: [] } });
    const info = await readMp3Info(paths[0]);
    expect(await commentOf(paths[0])).toMatch(new RegExp(`^Shop words #peak #deep_house.* #${long}$`)); // The tag "peak" has the same hashtag as the phase.
    expect(info.hidden).toMatchObject({ phase: 'peak', tags: expect.arrayContaining(['deep house', long]) });
    expect(info.tags).toEqual(expect.arrayContaining(['peak', 'deep house', long]));
    expect(statSync(paths[0]).size).not.toBe(size);
    const songIn = (text: string) => text.slice(text.indexOf(` <Song FilePath="${inXml(paths[0])}"`)).split('</Song>')[0];
    expect(songIn(readFileSync(database, 'utf8'))).toBe(songIn(collection).replace(/FileSize="\d+"/, `FileSize="${statSync(paths[0]).size}"`));
    const listNow = readFileSync(join(virtualDjDir, 'MyLists/Night one two.vdjfolder'), 'utf8');
    expect([route.includes(inXml(paths[0])), listNow.includes(inXml(paths[0]))]).toEqual([true, false]);
    expect((await exporter.plan(id)).outside).toEqual([]);

    // VirtualDJ saves its file before the undo. The size of the song still goes back.
    changeSong(database, paths[1], (song) => song.replace('<Infos ', '<Infos Seen="now" '));
    await expect(exporter.undo(2)).resolves.toMatchObject({ state: { is: 'undone', failed: [] } });
    expect(songIn(readFileSync(database, 'utf8'))).toContain(`FileSize="${statSync(paths[0]).size}"`);
    expect({ ...look(music, virtualDjDir), [database]: '' }).toEqual({ ...before, [database]: '' });
  });

  test('a hashtag of a different program stays in the file and in the list of the person, and the phase never becomes a tag', async () => {
    const { id, act, tracks, paths, library, sessions, exporter, home } = await start('words', { ...ONLY_MP3, hidden: false });
    const commentOf = async (path: string) => parseTag((await previewMp3(path, {})).before).comment();
    for (const path of paths.slice(0, 2)) {
      const { before } = await previewMp3(path, {});
      await replaceTag(path, hashOf(before), parseTag(before).change({ comment: '#vocal' }));
    }
    const tags = () => tracks.slice(0, 2).map(({ id: track }) => sessions.person().person.tags[track] ?? library.read().tracks.find((t) => t.id === track)!.tags);
    for (const phase of ['peak', 'release']) {
      act({ type: 'phase', ids: tracks.map((t) => t.id), phase });
      await exporter.run(id);
      expect(await Promise.all(paths.slice(0, 2).map(commentOf))).toEqual([`#${phase} #deep_house #vocal`, `#${phase} #vocal`]);
      expect(tags()).toEqual([['deep house', 'vocal'], ['vocal']]);
      expect(library.read().tracks.flatMap((t) => t.tags)).not.toContain(phase);
    }
    // The person removes the word. The undo of the export brings the old file back, but not the word in the list.
    act({ type: 'tag', ids: [tracks[0].id], tag: 'vocal', on: false, before: {} });
    const { id: run } = await exporter.run(id);
    expect(await commentOf(paths[0])).toBe('#release #deep_house');
    await exporter.undo(run);
    expect([await commentOf(paths[0]), tags()[0]]).toEqual(['#release #deep_house #vocal', ['deep house']]);

    // A track that left the set keeps its phase, also without a hidden tag.
    act({ type: 'remove', ids: [tracks[1].id] });
    act({ type: 'tag', ids: [tracks[1].id], tag: 'warm', on: true, before: { [tracks[1].id]: ['vocal'] } });
    await exporter.run(id);
    expect(await commentOf(paths[1])).toBe('#release #vocal #warm');

    // A tag that the person removes while Musicky exports it does not come back.
    act({ type: 'tag', ids: [tracks[0].id], tag: 'late', on: true, before: {} });
    const backups = readdirSync(join(home, 'backups')).length;
    const running = exporter.run(id);
    await vi.waitUntil(() => readdirSync(join(home, 'backups')).length > backups, { interval: 1 });
    act({ type: 'tag', ids: [tracks[0].id], tag: 'late', on: false, before: {} });
    await running;
    expect(tags()[0]).toEqual(['deep house']);
  });

  test('the second list of an older version is empty after the next export, but not a list of the person', async () => {
    const { id, act, db, tracks, paths, exporter, virtualDjDir } = await start('older');
    const listOf = (name: string) => join(virtualDjDir, 'MyLists', `${name}.vdjfolder`);
    act({ type: 'aside', ids: [tracks[1].id], aside: true });
    await exporter.run(id);
    // As the older version left it: its own name, and a note in the database.
    writeFileSync(listOf('Night one two, more'), readFileSync(listOf('Night one two, crate')));
    const more = () => readFileSync(listOf('Night one two, more'), 'utf8').includes(inXml(paths[1]));
    act({ type: 'aside', ids: [tracks[1].id], aside: false });
    await exporter.run(id);
    expect(more()).toBe(true);
    db.prepare("INSERT INTO own_lists (session, name, songs) SELECT session, 'Night one two, more', songs FROM own_lists WHERE name = 'Night one two, crate'").run();
    act({ type: 'aside', ids: [tracks[2].id], aside: true });
    await exporter.run(id);
    expect(more()).toBe(false);
  });

  test('with an empty set, only the files of the songs with changed tags change, and no list', async () => {
    const { id, act, tracks, paths, exporter, music, database, virtualDjDir } = await start('empty');
    await exporter.run(id);
    act({ type: 'remove', ids: tracks.map((t) => t.id) });
    act({ type: 'tag', ids: tracks.map((t) => t.id), tag: 'warm', on: true, before: Object.fromEntries(tracks.map((t, i) => [t.id, i ? t.tags : [...t.tags, 'deep house']])) });
    const before = look(music, virtualDjDir);
    const sizeless = () => readFileSync(database, 'utf8').replace(/FileSize="\d+"/g, '');
    const collection = sizeless();
    expect(await exporter.plan(id)).toMatchObject({ changes: [], outside: [{}, {}, {}] });
    await expect(exporter.run(id)).resolves.toMatchObject({ state: { is: 'done', written: 3, failed: [] } });
    expect(sizeless()).toBe(collection);
    const changed = Object.entries(look(music, virtualDjDir)).flatMap(([path, hash]) => (before[path] === hash ? [] : [path]));
    expect(changed.filter((path) => path !== database).sort()).toEqual([...paths].sort());
    expect((await Promise.all(paths.map(readMp3Info))).map((info) => info.hidden!.phase)).toEqual(['peak', 'peak', 'peak']);

    await expect(exporter.undo(2)).resolves.toMatchObject({ state: { is: 'undone', failed: [] } });
    expect(look(music, virtualDjDir)).toEqual(before);
  });
});
