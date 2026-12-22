import { open, readFile, realpath, rm, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { shownGroups, shownTrack } from '../core/layers';
import { routeOf } from '../core/session';
import { VIRTUALDJ, type ExportPlan, type ExportRun, type ExportTargets, type Track, type TrackId } from '../core/types';
import { putBack, readBackup, removeLeftovers, repair, writeWithBackup, type Entry } from './backup';
import type { Config } from './config';
import type { Database } from './database';
import { describeTrack, hashtagsOf, hiddenTag, type FinalAnalysis, type PlaceInSet } from './exportPlan';
import { ChangedError, hashOf, isOnlyInCloud } from './files';
import type { LibraryStore } from './library';
import { previewMp3, type Mp3Change } from './mp3';
import type { Sessions } from './sessions';
import { UserError } from './userError';
import { changeVirtualDj, chooseListName, isVirtualDjOpen, readVirtualDj, sectionCues, withoutExport, type OwnSongs, type SongWish, type VirtualDjChange } from './virtualdj';

/** Writes the route of a session to the MP3 files and to VirtualDJ, and can take each write back. */
export interface Exporter {
  plan(session: number): Promise<ExportPlan>;
  run(session: number): Promise<ExportRun>;
  /** The writes of all sessions, also of deleted ones, the newest first. Without the one that is not complete yet. */
  runs(): ExportRun[];
  /** Files that a different program changed after the export stay as they are. They are in `failed`. In the files of VirtualDJ, only the work of Musicky goes away. */
  undo(run: number): Promise<ExportRun>;
  /** Resolves when no export writes. */
  idle(): Promise<void>;
}

/** One track of the set, ready to write. */
interface Item {
  id: TrackId;
  file: string;
  hashtags: string[];
  change: Mp3Change;
  changed: (keyof Mp3Change)[];
  blocked: string | null;
  /** Null when the track is blocked. */
  song: SongWish | null;
}

interface Prepared {
  plan: ExportPlan;
  targets: ExportTargets;
  items: Item[];
  virtualDj: VirtualDjChange | null;
}

interface RunRow {
  id: number;
  result: string;
  backup: string;
  undone: number;
}

const AT_ONCE = 4;
/** Musicky keeps the backups of this number of writes, and all backups of the last days. */
const KEPT_RUNS = 30;
const KEPT_DAYS = 30;
const DAY = 24 * 3600 * 1000;
const NO_CHANGE = { added: false, cues: false, place: false };

const IN_CLOUD = 'The file is only in the cloud. Download it first.';
const REASONS: Record<string, string> = {
  ENOENT: 'The file is not at its place.',
  EACCES: 'macOS does not let Musicky change this file.',
  EPERM: 'macOS does not let Musicky change this file.',
  ENOSPC: 'The disk is full.',
  ETIMEDOUT: IN_CLOUD,
  EDEADLK: IN_CLOUD,
};
const reasonOf = (error: unknown) => REASONS[(error as NodeJS.ErrnoException).code ?? ''] ?? (error as Error).message;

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

type Failure = ExportRun['failed'][number];

export function createExporter(db: Database, config: Config, library: LibraryStore, sessions: Sessions): Exporter {
  const ownCues = db.prepare<[TrackId], { name: string; time: number }>('SELECT name, time FROM own_cues WHERE track = ?');
  const addOwnCue = db.prepare('INSERT OR IGNORE INTO own_cues (track, name, time) VALUES (?, ?, ?)');
  const tracksWithOwnCues = db.prepare<[], TrackId>('SELECT DISTINCT track FROM own_cues').pluck();
  const ownList = db.prepare<[number, string, string]>('SELECT 1 FROM own_lists WHERE session = ? AND name = ? AND songs = ?');
  const addOwnList = db.prepare('INSERT OR IGNORE INTO own_lists (session, name, songs) VALUES (?, ?, ?)');
  const allRuns = db.prepare<[], RunRow>('SELECT id, result, backup, undone FROM export_runs ORDER BY id DESC');
  const dropRun = db.prepare('DELETE FROM export_runs WHERE id = ?');
  const addRun = db.prepare('INSERT INTO export_runs (session, at, list, result, backup) VALUES (?, ?, ?, ?, ?)');
  const setResult = db.prepare('UPDATE export_runs SET result = ?, undone = ? WHERE id = ?');

  const songsHash = (songs: string[]) => hashOf(Buffer.from(songs.join('\n')));

  function runs(): ExportRun[] {
    let isNewest = true;
    return allRuns.all().filter((row) => row.id !== writing).map((row) => {
      const run = JSON.parse(row.result) as ExportRun;
      const undone = row.undone === 1;
      const canUndo = run.canUndo && isNewest && (!undone || run.failed.length > 0);
      isNewest &&= undone || !run.canUndo;
      return { ...run, id: row.id, undone, canUndo };
    });
  }

  /** Removes what a crash left beside the files, and the old backups. */
  async function tidy() {
    const rows = allRuns.all();
    for (const { backup } of rows) await removeLeftovers(backup);
    const isOld = ({ result }: RunRow) => Date.now() - Date.parse((JSON.parse(result) as ExportRun).at) > KEPT_DAYS * DAY;
    for (const { id, backup } of rows.slice(KEPT_RUNS).filter(isOld)) {
      if (dirname(backup) === backups) await rm(backup, { recursive: true, force: true });
      dropRun.run(id);
    }
  }
  const tidied = tidy().catch((error) => console.error('Musicky cannot clean the backups.', error));

  let working: Promise<unknown> | null = null;
  /** The run that is not complete yet. */
  let writing: number | null = null;
  async function alone<T>(work: () => Promise<T>): Promise<T> {
    if (working) throw new UserError('Musicky still writes an export. Wait until it is complete.', 409);
    try {
      const result = tidied.then(work);
      working = result;
      return await result;
    } finally {
      working = writing = null;
    }
  }

  const backups = join(config.home, 'backups');
  const readFinal = (id: TrackId): Promise<FinalAnalysis> =>
    readFile(join(config.analysisDir, 'final', `${id}.json`), 'utf8')
      .then((text) => JSON.parse(text))
      .catch(() => {
        throw new Error('The analysis of this track is not complete. Analyse it again.');
      });

  async function prepareTrack(id: TrackId, track: Track | undefined, place: PlaceInSet, targets: ExportTargets, at: Date): Promise<Item> {
    const hashtags = hashtagsOf(place.phase, track?.tags ?? []);
    const item: Item = { id, file: track?.file ?? id, hashtags, change: {}, changed: [], blocked: null, song: null };
    if (!track) return { ...item, blocked: 'This track is not in the library.' };
    try {
      const path = await realpath(library.pathOf(id));
      const state = await stat(path);
      if (isOnlyInCloud(state)) throw new Error(IN_CLOUD);
      const { artist, title, duration, grid, sections } = track;
      if (targets.visible) item.change.tags = hashtags;
      if (targets.hidden) {
        item.change.hidden = hiddenTag(track, await readFinal(id), place, at.toISOString());
      }
      const { before, after, changed } = await previewMp3(path, item.change);
      if (changed.length) await open(path, 'r+').then((file) => file.close()); // Fails when Musicky cannot write the file.
      item.changed = changed;
      item.song = { path, size: state.size - before.length + after.length, artist, title, duration, cues: sectionCues(grid, sections), ours: ownCues.all(id) };
      return item;
    } catch (error) {
      return { ...item, blocked: reasonOf(error), song: null };
    }
  }

  async function prepare(session: number, at: Date): Promise<Prepared> {
    const { name, state } = sessions.get(session);
    const { targets, set } = state;
    const known = library.read();
    const { person } = sessions.person();
    const shown = known.tracks.map((t) => shownTrack(t, person));
    const tracks = new Map(shown.map((t) => [t.id, t]));
    const groups = new Map(shownGroups(known.groups, person, shown).map((g) => [g.id, g.name]));
    const items = await forEach(routeOf(set), ({ id, phase }) => {
      const track = tracks.get(id);
      return prepareTrack(id, track, { phase, group: groups.get(track?.group ?? NaN) || null }, targets, at);
    });

    const list = chooseListName(config.virtualDjDir, name, (n, songs) => ownList.get(session, n, songsHash(songs)) != null);
    const files = targets.cues || targets.list ? readVirtualDj(config.virtualDjDir, list) : null;
    const listed = items.filter((item) => item.song);
    const virtualDj = files && changeVirtualDj(files, listed.map((item) => item.song!), targets, at);
    const changes = items.map((item) => {
      const place = listed.indexOf(item);
      const song = virtualDj?.songs[place] ?? NO_CHANGE;
      return describeTrack(item, { ...song, cueCount: item.song?.cues.length ?? 0, number: place + 1 });
    });
    return { plan: { changes, list, virtualDjOpen: await isVirtualDjOpen() }, targets, items, virtualDj };
  }

  async function writeTrack(folder: string, { id, change, changed, blocked, song }: Item): Promise<void> {
    if (blocked) throw new Error(blocked);
    if (!changed.length) return;
    const { before, after } = await previewMp3(song!.path, change);
    await writeWithBackup(folder, { id, path: song!.path, part: 'tag', before, after });
  }

  /** Remembers the cues and the list first. So Musicky knows them again, also when the write stops in the middle. */
  async function writeVirtualDj(folder: string, session: number, { plan, targets, items, virtualDj }: Prepared): Promise<void> {
    if (await isVirtualDjOpen()) throw new Error('VirtualDJ was opened during the export, so its files did not change.');
    db.transaction(() => {
      if (targets.cues) items.forEach(({ id, song }) => song?.cues.forEach((cue) => addOwnCue.run(id, cue.name, cue.time)));
      if (targets.list) addOwnList.run(session, plan.list, songsHash(virtualDj!.listed));
    })();
    for (const { path, before, after } of virtualDj!.files) {
      await writeWithBackup(folder, { id: VIRTUALDJ, path, part: 'file', before: before == null ? null : Buffer.from(before), after: Buffer.from(after) });
    }
  }

  async function write(session: number, at: Date, prepared: Prepared): Promise<ExportRun> {
    const { plan, items, virtualDj } = prepared;
    const folder = join(backups, at.toISOString().replace(/\W/g, '-'));
    const started = { at: at.toISOString(), list: plan.list, written: 0, failed: [], stopped: true, undone: false, canUndo: true };
    const id = Number(addRun.run(session, started.at, plan.list, JSON.stringify(started), folder).lastInsertRowid);
    writing = id;
    const attempt = (owner: string, work: Promise<void>) => work.then(() => [], (error): Failure[] => [{ id: owner, reason: reasonOf(error) }]);

    const failed = (await forEach(items, (item) => attempt(item.id, writeTrack(folder, item)))).flat();
    if (virtualDj?.files.length) failed.push(...(await attempt(VIRTUALDJ, writeVirtualDj(folder, session, prepared))));

    const isFailed = (owner: string) => failed.some((f) => f.id === owner);
    const written = plan.changes.filter((c) => !c.upToDate && !isFailed(c.id) && (c.mp3.length > 0 || !isFailed(VIRTUALDJ))).length;
    const wroteSome = (await readBackup(folder)).length > 0;
    const result = { ...started, written, failed, stopped: false, canUndo: wroteSome };
    setResult.run(JSON.stringify(result), 0, id);
    await library.refresh();
    return { ...result, id };
  }

  /** The songs with cues of Musicky, by real path, with the size that the files have now. */
  async function ownSongs(): Promise<OwnSongs> {
    const songs: OwnSongs = new Map();
    for (const id of tracksWithOwnCues.all()) {
      const path = library.read().tracks.some((t) => t.id === id) && (await realpath(library.pathOf(id)).catch(() => null));
      if (path) songs.set(path, { cues: ownCues.all(id), size: (await stat(path)).size });
    }
    return songs;
  }

  async function takeBack(row: RunRow): Promise<ExportRun> {
    const entries = await readBackup(row.backup);
    const run = JSON.parse(row.result) as ExportRun;
    if (entries.some((e) => e.part === 'file') && (await isVirtualDjOpen())) throw new UserError('VirtualDJ is open. Close it, then undo the export.', 409);
    const attempt = async (entry: Entry): Promise<Failure[]> => {
      try {
        await putBack(row.backup, entry);
        return [];
      } catch (error) {
        if (error instanceof ChangedError && entry.part === 'file') {
          const songs = await ownSongs();
          if (await repair(row.backup, entry, (now, before) => withoutExport(entry.path, now, before, run.list, songs))) return [];
        }
        const name = entry.part === 'file' ? `"${basename(entry.path)}"` : 'The file';
        return [{ id: entry.id, reason: error instanceof ChangedError ? `${name} changed after the export, so it stays as it is.` : reasonOf(error) }];
      }
    };
    const failed = (await forEach(entries.filter((e) => e.part === 'tag'), attempt)).flat();
    // The files of VirtualDJ come later and in their order: they need the new sizes, and to know if the list is gone.
    for (const entry of entries.filter((e) => e.part === 'file')) failed.push(...(await attempt(entry)));
    setResult.run(JSON.stringify({ ...run, failed }), 1, row.id);
    await library.refresh();
    return runs().find((r) => r.id === row.id)!;
  }

  return {
    plan: async (session) => (await prepare(session, new Date())).plan,
    run: (session) =>
      alone(async () => {
        const at = new Date();
        const prepared = await prepare(session, at);
        const { plan, targets } = prepared;
        if (plan.virtualDjOpen && (targets.cues || targets.list)) throw new UserError('VirtualDJ is open. Close it, or write only to the MP3 files.', 409);
        if (plan.changes.every((c) => c.upToDate)) throw new UserError(plan.changes.length ? 'All files are up to date.' : 'The set has no tracks.', 409);
        return write(session, at, prepared);
      }),
    runs,
    undo: (id) =>
      alone(async () => {
        const run = runs().find((r) => r.id === id);
        if (!run) throw new UserError('This export does not exist.', 404);
        if (!run.canUndo) throw new UserError(run.undone ? 'This export is not in the files any more.' : 'Undo the newer export first.', 409);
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
