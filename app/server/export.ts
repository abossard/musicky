import { open, readFile, realpath, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { shownTrack, taggedOutside } from '../core/layers';
import { said, type Said } from '../core/said';
import { routeOf } from '../core/session';
import { analysisOn, VIRTUALDJ_GRID } from '../core/edits';
import { canUndo, nextRun, type Failure, type RunEvent, type RunState } from '../core/exportRun';
import type { Link } from '../core/graph';
import { VIRTUALDJ, type ExportPlan, type ExportRun, type ExportTargets, type Grid, type SetItem, type Track, type TrackId } from '../core/types';
import { putBack, readBackup, removeLeftovers, repair, writeWithBackup, type Entry } from './backup';
import type { Config } from './config';
import type { Database } from './database';
import { describeTrack, hashtagsOf, type Mp3News } from './exportPlan';
import { ChangedError, hashOf, isOnlyInCloud } from './files';
import { createFileWords } from './fileWords';
import { createForeignTags } from './foreignTags';
import { makeHiddenTag, type FinalAnalysis } from './hiddenTag';
import type { LibraryStore } from './library';
import { previewMp3, readMp3Info, type Mp3Change } from './mp3';
import { sectionCues } from './sectionCues';
import type { Sessions } from './sessions';
import { saidOf, UserError } from './userError';
import { hasVirtualDj, isVirtualDjOpen, planVirtualDj, withoutExport, type OwnSongs, type OwnWork, type SongWish, type VirtualDjPlan } from './virtualdj';

/** Writes the set of a session to the MP3 files and to VirtualDJ, and the changed tags of all other songs to their files. It can take each write back. */
export interface Exporter {
  plan(session: number): Promise<ExportPlan>;
  run(session: number): Promise<ExportRun>;
  /** The writes of all sessions, also of deleted ones, the newest first. Without the one that is not complete yet. */
  runs(): ExportRun[];
  /** Files that a different program changed after the export stay as they are, and the state names them. In the files of VirtualDJ, only the work of Musicky goes away. */
  undo(run: number): Promise<ExportRun>;
  /** Resolves when no export writes. */
  idle(): Promise<void>;
}

/** One track, ready to write. */
interface Item {
  track: Pick<Track, 'id' | 'file' | 'duration' | 'artist' | 'title' | 'tags'>;
  aside: boolean;
  blocked: Said | string | null;
  /** The real path, also when the file is not there now. Null when the track is not in the library. */
  place: string | null;
  /** Null when the track is blocked. */
  ready: { change: Mp3Change; news: Mp3News; song: SongWish; phase: string; isResized: boolean } | null;
}

interface Prepared {
  plan: ExportPlan;
  targets: ExportTargets;
  items: Item[];
  /** The songs that are not in the set. */
  outside: Item[];
  virtualDj: VirtualDjPlan;
}

/** What the person knows, for all tracks of a write. */
interface Around {
  source: Map<TrackId, Track>;
  shown: Map<TrackId, Track>;
  links: Map<TrackId, Link[]>;
  person: ReturnType<Sessions['person']>['person'];
}

interface RunRow {
  id: number;
  at: string;
  list: string;
  more: string | null;
  /** RunState as JSON. */
  state: string;
  backup: string;
}

const AT_ONCE = 4;
/** Musicky keeps the backups of this number of writes, and all backups of the last days. */
const KEPT_RUNS = 30;
const KEPT_DAYS = 30;
const DAY = 24 * 3600 * 1000;

const IN_CLOUD = said('server_file_in_cloud');
const REASONS: Record<string, Said> = {
  ENOENT: said('server_file_not_found'),
  EACCES: said('server_file_not_editable'),
  EPERM: said('server_file_not_editable'),
  ENOSPC: said('server_disk_full'),
  ETIMEDOUT: IN_CLOUD,
  EDEADLK: IN_CLOUD,
};
const reasonOf = (error: unknown) => REASONS[(error as NodeJS.ErrnoException).code ?? ''] ?? saidOf(error);

const isSameGrid = (a: Pick<Grid, 'period' | 'firstDownbeat'>, b: typeof a) => a.period === b.period && a.firstDownbeat === b.firstDownbeat;

/** Runs `work` for all items, a few at a time. The results are in the order of the items. */
async function forEach<T, R>(items: T[], work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i]);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return results;
}

/** The real path of a file. When the file is away, its folder can still be there. */
const realPlace = (path: string) => realpath(path).catch(() => realpath(dirname(path)).then((folder) => join(folder, basename(path)), () => path));

export function createExporter(db: Database, config: Config, library: LibraryStore, sessions: Sessions): Exporter {
  const ownCues = db.prepare<[TrackId], OwnWork['cues'][number]>('SELECT name, time FROM own_cues WHERE track = ?');
  const addOwnCue = db.prepare('INSERT OR IGNORE INTO own_cues (track, name, time) VALUES (?, ?, ?)');
  const ownGrids = db.prepare<[TrackId], OwnWork['grids'][number]>('SELECT period, phase FROM own_grids WHERE track = ?');
  const addOwnGrid = db.prepare('INSERT OR IGNORE INTO own_grids (track, period, phase) VALUES (?, ?, ?)');
  const tracksWithOwnWork = db.prepare<[], TrackId>('SELECT track FROM own_cues UNION SELECT track FROM own_grids').pluck();
  const ownList = db.prepare<[number, string, string]>('SELECT 1 FROM own_lists WHERE session = ? AND name = ? AND songs = ?');
  const addOwnList = db.prepare('INSERT OR IGNORE INTO own_lists (session, name, songs) VALUES (?, ?, ?)');
  const allRuns = db.prepare<[], RunRow>('SELECT id, at, list, more, state, backup FROM export_runs ORDER BY id DESC');
  const dropRun = db.prepare('DELETE FROM export_runs WHERE id = ?');
  const addRun = db.prepare('INSERT INTO export_runs (session, at, list, more, state, backup) VALUES (?, ?, ?, ?, ?, ?)');
  const setState = db.prepare('UPDATE export_runs SET state = ? WHERE id = ?');
  const ownTags = createForeignTags(db);
  const fileWords = createFileWords(db);

  const songsHash = (songs: string[]) => hashOf(Buffer.from(songs.join('\n')));
  const ownWork = (id: TrackId): OwnWork => ({ cues: ownCues.all(id), grids: ownGrids.all(id) });

  const stateOf = (row: RunRow) => JSON.parse(row.state) as RunState;
  /** The one place where the state of an export changes. */
  function step(id: number, state: RunState, event: RunEvent): void {
    setState.run(JSON.stringify(nextRun(state, event)), id);
  }

  function runs(): ExportRun[] {
    let isNewest = true;
    return allRuns.all().flatMap((row) => {
      const { id, at, list, more } = row;
      const state = stateOf(row);
      if (state.is === 'writing') return [];
      const run = { id, at, list, more, state, canUndo: isNewest && canUndo(state) };
      isNewest &&= state.is === 'undone' || !canUndo(state);
      return [run];
    });
  }

  /** Removes what a crash left beside the files, and the old backups. */
  async function tidy() {
    const rows = allRuns.all();
    for (const row of rows) step(row.id, stateOf(row), { type: 'restart' });
    for (const { backup } of rows) await removeLeftovers(backup);
    const isOld = ({ at }: RunRow) => Date.now() - Date.parse(at) > KEPT_DAYS * DAY;
    for (const { id, backup } of rows.slice(KEPT_RUNS).filter(isOld)) {
      if (dirname(backup) === backups) await rm(backup, { recursive: true, force: true });
      dropRun.run(id);
    }
  }
  const tidied = tidy().catch((error) => console.error('Musicky cannot clean the backups.', error));

  let working: Promise<unknown> | null = null;
  async function alone<T>(work: () => Promise<T>): Promise<T> {
    if (working) throw new UserError(said('server_export_running'), 409);
    try {
      const result = tidied.then(work);
      working = result;
      return await result;
    } finally {
      working = null;
    }
  }

  const backups = join(config.home, 'backups');
  const readFinal = (id: TrackId): Promise<FinalAnalysis> =>
    readFile(join(config.analysisDir, 'final', `${id}.json`), 'utf8')
      .then((text) => JSON.parse(text))
      .catch(() => {
        throw new UserError(said('server_analysis_incomplete'), 500);
      });

  function lookAround(): Around {
    const { tracks } = library.read();
    const { person } = sessions.person();
    const shown = tracks.map((t) => shownTrack(t, person));
    return {
      source: new Map(tracks.map((t) => [t.id, t])),
      shown: new Map(shown.map((t) => [t.id, t])),
      links: Map.groupBy(Object.values(person.links), (link) => link.from),
      person,
    };
  }

  /** Without a phase, the song is not in the set: the phase that an earlier write put into its file stays. */
  async function prepareTrack({ id, ...item }: Omit<SetItem, 'phase'> & { phase?: string }, { source, shown, links, person }: Around, targets: ExportTargets, at: Date): Promise<Item> {
    const aside = item.aside === true;
    const track = shown.get(id);
    if (!track) return { track: { id, file: id, duration: 0, artist: '', title: id, tags: [] }, aside, blocked: said('server_track_unknown'), place: null, ready: null };
    const place = await realPlace(library.pathOf(id));
    try {
      const path = await realpath(place);
      const state = await stat(path);
      if (isOnlyInCloud(state)) throw new UserError(IN_CLOUD, 500);
      const edit = person.edits[id];
      const original = source.get(id)!;
      const inFile = item.phase == null ? await readMp3Info(path) : null;
      const phase = item.phase ?? fileWords.phaseIn(id, inFile!.tags) ?? inFile!.hidden?.phase ?? '';
      const hashtags = hashtagsOf(phase, track.tags);
      const hidden = targets.hidden ? makeHiddenTag({ source: original, final: await readFinal(id), events: library.track(id).events, track, edit, links: links.get(id) ?? [], phase }, at.toISOString()) : undefined;
      const change = { ...(hidden && { hidden }), ...(targets.visible && { tags: hashtags }) };
      const { before, after, changed, hidden: old } = await previewMp3(path, change);
      if (changed.length) await open(path, 'r+').then((file) => file.close()); // Fails when Musicky cannot write the file.
      const { artist, title, duration, grid, sections } = track;
      return {
        track,
        aside,
        blocked: null,
        place,
        ready: {
          change,
          phase,
          isResized: before.length !== after.length,
          news: { changed, old, fresh: hidden, hashtags, original: analysisOn(grid, original).sections, isGridKept: grid.by != null && grid.by !== VIRTUALDJ_GRID && edit?.grid?.source !== 'virtualdj' && isSameGrid(original.grid, grid) },
          song: { path, size: state.size - before.length + after.length, artist, title, duration, cues: sectionCues(grid, sections), grid: grid.by && grid.by !== VIRTUALDJ_GRID ? grid : null, aside, own: ownWork(id) },
        },
      };
    } catch (error) {
      return { track, aside, blocked: reasonOf(error), place, ready: null };
    }
  }

  async function prepare(session: number, at: Date, isNewLook: boolean): Promise<Prepared> {
    const { name, state } = sessions.get(session);
    const { targets, set } = state;
    // A different program can have changed the hashtags of a file since the last look.
    if (isNewLook) await library.refresh();
    const around = lookAround();
    const items = await forEach([...routeOf(set), ...set.filter((item) => item.aside)], (item) => prepareTrack(item, around, targets, at));
    const others = targets.outside === false ? [] : taggedOutside([...around.source.values()], set, around.person);
    const outside = await forEach(others, ({ id }) => prepareTrack({ id }, around, targets, at));

    // A song that Musicky cannot write now keeps its place in the list.
    const listed = items.filter((item) => item.place != null);
    const wishFor = ({ track: { artist, title, duration }, aside, place, ready }: Item): SongWish =>
      ready?.song ?? { path: place!, size: 0, artist, title, duration, cues: [], grid: null, aside, own: { cues: [], grids: [] }, isBlocked: true };
    const isOurList = (list: string, songs: string[]) => ownList.get(session, list, songsHash(songs)) != null;
    const resized = outside.flatMap(({ ready }) => (ready?.isResized ? [ready.song] : []));
    // A set without a song that Musicky can write does not change the list of an earlier write.
    const virtualDj = planVirtualDj(config.virtualDjDir, { name, songs: listed.map(wishFor), resized, targets: { ...targets, list: targets.list && items.some((item) => item.ready) }, isOurList, now: at });
    const describe = (item: Item, song?: VirtualDjPlan['songs'][number]) =>
      describeTrack({ track: item.track, aside: item.aside, blocked: item.blocked, mp3: item.ready?.news ?? null, virtualDj: song, cues: item.ready?.song.cues.length ?? 0 });
    const changes = items.map((item) => describe(item, item.ready ? virtualDj.songs[listed.indexOf(item)] : undefined));
    const { route: main, more } = virtualDj;
    const plan: ExportPlan = { changes, outside: outside.map((item) => describe(item)), list: main.name, more: more.songs.length ? more.name : null, virtualDj: !hasVirtualDj(config.virtualDjDir) ? 'absent' : (await isVirtualDjOpen()) ? 'open' : 'closed' };
    return { plan, targets, items, outside, virtualDj };
  }

  async function writeTrack(folder: string, { track, blocked, ready }: Item): Promise<void> {
    if (!ready) throw new UserError(blocked!, 500);
    const { change, news, song, phase } = ready;
    const { id } = track;
    if (!news.changed.length) return;
    if (news.fresh) ownTags.remember(id, news.fresh.written);
    if (change.tags) fileWords.write(id, phase, track.tags);
    const { before, after } = await previewMp3(song.path, change);
    await writeWithBackup(folder, { id, path: song.path, part: 'tag', before, after });
  }

  /** Remembers its work first. So Musicky knows it again, also when the write stops in the middle. */
  async function writeVirtualDj(folder: string, session: number, { targets, items, virtualDj }: Prepared): Promise<void> {
    if (await isVirtualDjOpen()) throw new UserError(said('server_virtualdj_opened'), 500);
    db.transaction(() => {
      items.filter((item) => item.place != null).forEach(({ track: { id }, ready }, i) => {
        const { grid } = virtualDj.songs[i];
        if (targets.cues) ready?.song.cues.forEach((cue) => addOwnCue.run(id, cue.name, cue.time));
        if (grid) addOwnGrid.run(id, grid.fresh.period, grid.fresh.phase);
      });
      if (targets.list && items.length) [virtualDj.route, virtualDj.more].forEach(({ name, songs }) => addOwnList.run(session, name, songsHash(songs)));
    })();
    for (const { path, before, after } of virtualDj.files) {
      await writeWithBackup(folder, { id: VIRTUALDJ, path, part: 'file', before: before == null ? null : Buffer.from(before), after: Buffer.from(after) });
    }
  }

  async function write(session: number, at: Date, prepared: Prepared): Promise<ExportRun> {
    const { plan, items, outside, virtualDj } = prepared;
    const folder = join(backups, at.toISOString().replace(/\W/g, '-'));
    const writing = nextRun({ is: 'planned' }, { type: 'write' });
    const id = Number(addRun.run(session, at.toISOString(), plan.list, plan.more, JSON.stringify(writing), folder).lastInsertRowid);
    const attempt = (owner: string, work: Promise<void>) => work.then(() => [], (error): Failure[] => [{ id: owner, reason: reasonOf(error) }]);

    const failed = (await forEach([...items, ...outside], (item) => attempt(item.track.id, writeTrack(folder, item)))).flat();
    if (virtualDj.files.length) failed.push(...(await attempt(VIRTUALDJ, writeVirtualDj(folder, session, prepared))));

    const isFailed = (owner: string) => failed.some((f) => f.id === owner);
    const written = [...plan.changes, ...plan.outside].filter((c) => !c.upToDate && !isFailed(c.id) && (c.mp3.length > 0 || !isFailed(VIRTUALDJ))).length;
    step(id, writing, { type: 'written', written, failed, changedFiles: (await readBackup(folder)).length > 0 });
    await library.refresh();
    return runs().find((run) => run.id === id)!;
  }

  /** The songs with work of Musicky and the songs of this export, by real path, with the size that the files have now. */
  async function ownSongs(entries: Entry[]): Promise<OwnSongs> {
    const songs: OwnSongs = new Map();
    for (const { path, part } of entries) if (part === 'tag') await stat(path).then(({ size }) => songs.set(path, { cues: [], grids: [], size }), () => null);
    for (const id of tracksWithOwnWork.all()) {
      const path = library.read().tracks.some((t) => t.id === id) && (await realpath(library.pathOf(id)).catch(() => null));
      if (path) songs.set(path, { ...ownWork(id), size: (await stat(path)).size });
    }
    return songs;
  }

  async function takeBack(row: RunRow): Promise<ExportRun> {
    const entries = await readBackup(row.backup);
    if (entries.some((e) => e.part === 'file') && (await isVirtualDjOpen())) throw new UserError(said('server_close_virtualdj_to_undo'), 409);
    const lists = [row.list, row.more].filter((name) => name != null);
    const attempt = async (entry: Entry): Promise<Failure[]> => {
      try {
        await putBack(row.backup, entry);
        return [];
      } catch (error) {
        if (error instanceof ChangedError && entry.part === 'file') {
          const songs = await ownSongs(entries);
          if (await repair(row.backup, entry, (now, before) => withoutExport(entry.path, now, before, lists, songs))) return [];
        }
        const edited = entry.part === 'file' ? said('server_list_edited_after_export', { name: basename(entry.path) }) : said('server_file_edited_after_export');
        return [{ id: entry.id, reason: error instanceof ChangedError ? edited : reasonOf(error) }];
      }
    };
    const failed = (await forEach(entries.filter((e) => e.part === 'tag'), attempt)).flat();
    // The files of VirtualDJ come later and in their order: they need the new sizes, and to know if the lists are gone.
    for (const entry of entries.filter((e) => e.part === 'file')) failed.push(...(await attempt(entry)));
    step(row.id, stateOf(row), { type: 'undo', failed });
    await library.refresh();
    return runs().find((r) => r.id === row.id)!;
  }

  return {
    // During a write or an undo, the files change all the time. A new look then gives each window a new library, and each window asks for a plan again.
    plan: async (session) => (await prepare(session, new Date(), !working)).plan,
    run: (session) =>
      alone(async () => {
        const at = new Date();
        const prepared = await prepare(session, at, true);
        const { plan, targets } = prepared;
        if (plan.virtualDj === 'open' && (targets.cues || targets.list || targets.grids)) throw new UserError(said('server_close_virtualdj'), 409);
        const changes = [...plan.changes, ...plan.outside];
        if (changes.every((c) => c.upToDate)) throw new UserError(changes.length ? said('server_up_to_date') : said('server_empty_set'), 409);
        return write(session, at, prepared);
      }),
    runs,
    undo: (id) =>
      alone(async () => {
        const run = runs().find((r) => r.id === id);
        if (!run) throw new UserError(said('server_export_unknown'), 404);
        if (!run.canUndo) throw new UserError(run.state.is === 'undone' ? said('server_already_undone') : said('server_undo_newer_first'), 409);
        return takeBack(allRuns.all().find((row) => row.id === id)!);
      }),
    idle: async () => void (await (working ?? tidied).catch(() => {})),
  };
}

export function registerExport(server: FastifyInstance, exporter: Exporter) {
  type ById = { Params: { id: string } };
  server.get<ById>('/api/sessions/:id/export', (request) => exporter.plan(Number(request.params.id)));
  server.post<ById>('/api/sessions/:id/export', (request) => exporter.run(Number(request.params.id)));
  server.get('/api/export-runs', async () => exporter.runs());
  server.post<ById>('/api/export-runs/:id/undo', (request) => exporter.undo(Number(request.params.id)));
  server.addHook('preClose', () => exporter.idle());
}
