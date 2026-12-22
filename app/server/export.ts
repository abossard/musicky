import { readFile, realpath, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { sessionGroups, sessionTracks } from '../core/session';
import type { ExportPlan, ExportRun, ExportTargets, Track, TrackId } from '../core/types';
import { putBack, readBackup, writeWithBackup } from './backup';
import type { Config } from './config';
import type { Database } from './database';
import { describeTrack, hashtagsOf, hiddenTag, type FinalAnalysis, type PlaceInSet } from './exportPlan';
import { ChangedError } from './files';
import type { LibraryStore } from './library';
import { previewMp3, type Mp3Change } from './mp3';
import type { Sessions } from './sessions';
import { UserError } from './userError';
import { changeVirtualDj, chooseListName, isVirtualDjOpen, readVirtualDj, sectionCues, type SongWish, type VirtualDjChange } from './virtualdj';

/** Writes the set of a session to the MP3 files and to VirtualDJ, and can take each write back. */
export interface Exporter {
  plan(session: number): Promise<ExportPlan>;
  run(session: number): Promise<ExportRun>;
  /** The complete runs, the newest first. */
  runs(session: number): ExportRun[];
  /** Files that a different program changed after the export stay as they are. They are in `failed`. */
  undo(run: number): Promise<ExportRun>;
  /** Resolves when no export writes. */
  idle(): Promise<void>;
}

/** Stands in `failed` for the files of VirtualDJ, which belong to no track. */
const VIRTUALDJ = 'VirtualDJ';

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
const NO_CHANGE = { added: false, cues: false, place: false };

const REASONS: Record<string, string> = {
  ENOENT: 'The file is not at its place.',
  EACCES: 'macOS does not let Musicky change this file.',
  EPERM: 'macOS does not let Musicky change this file.',
  ENOSPC: 'The disk is full.',
  ETIMEDOUT: 'The file is only in the cloud. Download it first.',
  EDEADLK: 'The file is only in the cloud. Download it first.',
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
  const ownList = db.prepare<[string, number]>('SELECT 1 FROM own_lists WHERE name = ? AND session = ?');
  const addOwnList = db.prepare('INSERT OR REPLACE INTO own_lists (name, session) VALUES (?, ?)');
  const runsOf = db.prepare<[number], RunRow>('SELECT id, result, backup, undone FROM export_runs WHERE session = ? ORDER BY id DESC');
  const oneRun = db.prepare<[number], RunRow>('SELECT id, result, backup, undone FROM export_runs WHERE id = ?');
  const addRun = db.prepare('INSERT INTO export_runs (session, at, list, result, backup) VALUES (?, ?, ?, ?, ?)');
  const setResult = db.prepare('UPDATE export_runs SET result = ?, undone = ? WHERE id = ?');

  const toRun = (row: RunRow): ExportRun => ({ ...JSON.parse(row.result), id: row.id, undone: row.undone === 1 });

  let working: Promise<unknown> | null = null;
  /** The run that is not complete yet. */
  let writing: number | null = null;
  async function alone<T>(work: () => Promise<T>): Promise<T> {
    if (working) throw new UserError('Musicky still writes an export. Wait until it is complete.', 409);
    try {
      return await (working = work());
    } finally {
      working = writing = null;
    }
  }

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
      const { size } = await stat(path);
      const { artist, title, duration, grid, sections } = track;
      item.song = { path, size, artist, title, duration, cues: sectionCues(grid, sections), ours: ownCues.all(id) };
      if (targets.visible) item.change.tags = hashtags;
      if (targets.hidden) {
        item.change.hidden = hiddenTag(track, await readFinal(id), place, at.toISOString());
      }
      item.changed = (await previewMp3(path, item.change)).changed;
      return item;
    } catch (error) {
      return { ...item, blocked: reasonOf(error), song: null };
    }
  }

  async function prepare(session: number, at: Date): Promise<Prepared> {
    const { name, state } = sessions.get(session);
    const { targets, set } = state;
    const known = library.read();
    const shown = sessionTracks(known.tracks, state);
    const tracks = new Map(shown.map((t) => [t.id, t]));
    const groups = new Map(sessionGroups(known.groups, state, shown).map((g) => [g.id, g.name]));
    const items = await forEach(set, ({ id, phase }) => {
      const track = tracks.get(id);
      return prepareTrack(id, track, { phase, group: groups.get(track?.group ?? NaN) || null }, targets, at);
    });

    const list = chooseListName(config.virtualDjDir, name, (n) => ownList.get(n, session) != null);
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
      if (targets.list) addOwnList.run(plan.list, session);
    })();
    for (const { path, before, after } of virtualDj!.files) {
      await writeWithBackup(folder, { id: VIRTUALDJ, path, part: 'file', before: before == null ? null : Buffer.from(before), after: Buffer.from(after) });
    }
  }

  async function write(session: number, at: Date, prepared: Prepared): Promise<ExportRun> {
    const { plan, items, virtualDj } = prepared;
    const folder = join(config.home, 'backups', at.toISOString().replace(/\W/g, '-'));
    const started: Omit<ExportRun, 'id'> = { at: at.toISOString(), list: plan.list, written: 0, failed: [], undone: false };
    const id = Number(addRun.run(session, started.at, plan.list, JSON.stringify(started), folder).lastInsertRowid);
    writing = id;
    const attempt = (owner: string, work: Promise<void>) => work.then(() => [], (error): Failure[] => [{ id: owner, reason: reasonOf(error) }]);

    const failed = (await forEach(items, (item) => attempt(item.id, writeTrack(folder, item)))).flat();
    if (virtualDj?.files.length) failed.push(...(await attempt(VIRTUALDJ, writeVirtualDj(folder, session, prepared))));

    const isFailed = (owner: string) => failed.some((f) => f.id === owner);
    const written = plan.changes.filter((c) => !c.upToDate && !isFailed(c.id) && (c.mp3.length > 0 || !isFailed(VIRTUALDJ))).length;
    setResult.run(JSON.stringify({ ...started, written, failed }), 0, id);
    await library.refresh();
    return { ...started, id, written, failed };
  }

  async function takeBack(row: RunRow): Promise<ExportRun> {
    const entries = await readBackup(row.backup);
    if (entries.some((e) => e.part === 'file') && (await isVirtualDjOpen())) throw new UserError('VirtualDJ is open. Close it, then undo the export.', 409);
    const results = await forEach(entries, async (entry): Promise<Failure[]> => {
      try {
        await putBack(row.backup, entry);
        return [];
      } catch (error) {
        const name = entry.part === 'file' ? `"${basename(entry.path)}"` : 'The file';
        return [{ id: entry.id, reason: error instanceof ChangedError ? `${name} changed after the export, so it stays as it is.` : reasonOf(error) }];
      }
    });
    const failed = results.flat();
    const undone = !entries.length || failed.length < entries.length;
    const run = { ...toRun(row), failed, undone };
    setResult.run(JSON.stringify(run), undone ? 1 : 0, row.id);
    await library.refresh();
    return run;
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
    runs: (session) => runsOf.all(session).filter((row) => row.id !== writing).map(toRun),
    undo: (run) =>
      alone(async () => {
        const row = oneRun.get(run);
        if (!row) throw new UserError('This export does not exist.', 404);
        if (row.undone) throw new UserError('This export is not in the files any more.', 409);
        return takeBack(row);
      }),
    idle: async () => void (await working?.catch(() => {})),
  };
}

export function registerExport(server: FastifyInstance, exporter: Exporter) {
  type ById = { Params: { id: string } };
  server.get<ById>('/api/sessions/:id/export', (request) => exporter.plan(Number(request.params.id)));
  server.post<ById>('/api/sessions/:id/export', (request) => exporter.run(Number(request.params.id)));
  server.get<ById>('/api/sessions/:id/export/runs', async (request) => exporter.runs(Number(request.params.id)));
  server.post<ById>('/api/export-runs/:id/undo', (request) => exporter.undo(Number(request.params.id)));
  server.addHook('preClose', () => exporter.idle());
}
