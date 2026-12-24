import { execFile } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { said } from '../core/said';
import type { Grid } from '../core/types';
import { changeSong, factsOf, findSongs, listOf, newSong, pathsInList, replaceSongs, type BeatGrid, type Cue, type NewSong, type SongFacts, type SongPlace } from './virtualdjXml';
import { UserError } from './userError';

/** What Musicky reads from the VirtualDJ collection for one file. */
export interface VirtualDjSong extends SongFacts {
  path: string;
}

/** The songs of database.xml, by real path (links resolved). An empty map when VirtualDJ is not on this computer. Fails when the file is not complete. */
export function readCollection(dir: string): Map<string, VirtualDjSong> {
  const database = readDatabase(dir) ?? '';
  const songs = new Map<string, VirtualDjSong>();
  for (const { path, real, from, to } of placesByFile(database)) {
    // Old lists can add a file a second time with a detour in its path. The direct path wins.
    if (!songs.has(real) || path === real) songs.set(real, { path: real, ...factsOf(database.slice(from, to)) });
  }
  return songs;
}

export const hasVirtualDj = (dir: string) => existsSync(join(dir, DATABASE));

/** Is the VirtualDJ app open? It writes its database when it closes, so Musicky must not write while it is open. */
export function isVirtualDjOpen(): Promise<boolean> {
  const NOT_FOUND = 1;
  return new Promise((resolve) => execFile('pgrep', ['-x', 'VirtualDJ'], (error) => resolve(error?.code !== NOT_FOUND)));
}

/** What Musicky wrote for a song before. All other cues and beat grids belong to the person. */
export interface OwnWork {
  cues: Pick<Cue, 'name' | 'time'>[];
  grids: BeatGrid[];
}

export interface SongWish extends NewSong {
  cues: Cue[];
  /** The beat grid of the person. Null: the one in VirtualDJ stays. */
  grid: Grid | null;
  /** The song is not on the route, so it goes to the second list. */
  aside: boolean;
  own: OwnWork;
  /** Musicky cannot write the file now. The song keeps its place in the list, and nothing else of it changes. */
  isBlocked?: boolean;
}

export interface VirtualDjWish {
  /** Name of the list with the route. The songs that are aside go to "<name>, crate". */
  name: string;
  /** In the order of the lists. */
  songs: SongWish[];
  targets: { cues: boolean; list: boolean; grids?: boolean };
  /** Other songs whose files get a new size. Only their size changes in the collection. */
  resized: { path: string; size: number }[];
  /** Did Musicky write a list with this name and these songs? A list that the person made or changed stays, and Musicky takes a different name. */
  isOurList(name: string, songs: string[]): boolean;
  now: Date;
}

export interface SongNews {
  added: boolean;
  cues: boolean;
  /** The new place in its list, from 1, or null when the place stays. */
  place: number | null;
  /** The beat grid that goes away and the one that comes. */
  grid: { old: BeatGrid; fresh: BeatGrid } | null;
  /** The person wants to write a beat grid, but VirtualDJ has none, or one that follows a tempo that changes. */
  gridStays: boolean;
}

export interface FileChange {
  path: string;
  before: string | null;
  after: string;
}

export interface List {
  name: string;
  /** The paths of the songs. */
  songs: string[];
}

export interface VirtualDjPlan {
  route: List;
  /** The songs that are aside. Without songs, Musicky only empties a list from before. */
  more: List;
  /** For each song, in the same order. Empty when VirtualDJ is not on this computer, or when it gets nothing. */
  songs: SongNews[];
  /** Only the files that differ. */
  files: FileChange[];
}

/** Calculate the new VirtualDJ files for these songs. It writes nothing. */
export function planVirtualDj(dir: string, { name, songs: wishes, resized, targets, isOurList, now }: VirtualDjWish): VirtualDjPlan {
  const routeName = freeListName(dir, safeName(name), isOurList);
  const moreName = freeListName(dir, `${routeName}, crate`, isOurList);
  const database = targets.cues || targets.list || targets.grids ? readDatabase(dir) : null;
  if (database == null) {
    const plain = (listName: string, aside: boolean) => ({ name: listName, songs: wishes.filter((w) => w.aside === aside).map((w) => w.path) });
    return { route: plain(routeName, false), more: plain(moreName, true), songs: [], files: [] };
  }

  const places = placesByFile(database);
  const songs = wishes.map((wish) => {
    const changes = places.filter((p) => isSamePath(p.real, wish.path)).map((place) => changeIn(database.slice(place.from, place.to), place, wish, targets));
    const main = changes.find((c) => c.place.path === c.place.real) ?? changes[0];
    const cues = targets.cues ? { wanted: wish.cues, ours: wish.own.cues } : undefined;
    return {
      path: main?.place.path ?? wish.path,
      aside: wish.aside,
      text: main?.text ?? changeSong(newSong(wish, Math.floor(now.getTime() / 1000)), { cues }),
      changes: changes.filter((c) => c.text !== c.before),
      added: !main && !wish.isBlocked,
      isGone: !main && !!wish.isBlocked,
      cues: targets.cues && (!main || changes.some((c) => c.hasNewCues)),
      grid: main?.grid ?? null,
      gridStays: targets.grids === true && wish.grid != null && !main?.hasGrid,
    };
  });

  const sizes = resized.flatMap(({ path, size }) =>
    places.filter((p) => isSamePath(p.real, path)).map((place) => {
      const before = database.slice(place.from, place.to);
      return { place, before, text: changeSong(before, { size }) };
    }),
  );

  const list = (listName: string, members: typeof songs) => {
    const before = readText(listFile(dir, listName));
    const old = pathsInList(before ?? '');
    const isLast = (i: number) => i === members.length - 1;
    const moved = members.map((s, i) => targets.list && (old[i] !== s.path || (isLast(i) && old.length > members.length)));
    const isEmptyNow = targets.list && !members.length && old.length > 0;
    return { name: listName, songs: members.map((s) => s.path), members, moved, before, after: moved.includes(true) || isEmptyNow ? listOf(members.map((s) => s.text)) : before };
  };
  const route = list(routeName, songs.filter((s) => !s.aside && !s.isGone));
  const more = list(moreName, songs.filter((s) => s.aside && !s.isGone));
  // Before, the second list had the name "<session>, more". Musicky empties only its own one.
  const oldName = `${routeName}, more`;
  const oldMore = isOurList(oldName, pathsInList(readText(listFile(dir, oldName)) ?? '')) ? [list(oldName, [])] : [];
  const placeOf = (song: (typeof songs)[number]) => {
    const { members, moved } = song.aside ? more : route;
    const at = members.indexOf(song);
    return moved[at] ? at + 1 : null;
  };

  const order = readText(join(dir, LISTS, ORDER));
  const missing = [route, more].filter((l) => targets.list && l.members.length && order != null && !order.split(/\r?\n/).includes(l.name));
  const all = [
    { path: join(dir, DATABASE), before: database, after: replaceSongs(database, [...songs.flatMap((s) => s.changes), ...sizes.filter((c) => c.text !== c.before)], songs.filter((s) => s.added).map((s) => s.text)) },
    ...[route, more, ...oldMore].map(({ name: listName, before, after }) => ({ path: listFile(dir, listName), before, after })),
    { path: join(dir, LISTS, ORDER), before: order, after: missing.length ? `${order!.replace(/([^\n])$/, '$1\n')}${missing.map((l) => `${l.name}\n`).join('')}` : order },
  ];
  return {
    route: { name: route.name, songs: route.songs },
    more: { name: more.name, songs: more.songs },
    songs: songs.map((s) => ({ added: s.added, cues: s.cues, place: placeOf(s), grid: s.grid, gridStays: s.gridStays })),
    files: all.filter((f): f is FileChange => f.after != null && f.after !== f.before),
  };
}

function changeIn(before: string, place: FilePlace, { cues, grid, size, own, isBlocked }: SongWish, targets: VirtualDjWish['targets']) {
  const old = factsOf(before).grid;
  const fresh = targets.grids && grid && old ? gridFor(grid, old) : null;
  const cued = changeSong(before, { cues: targets.cues && !isBlocked ? { wanted: cues, ours: own.cues } : undefined });
  return { place, before, hasNewCues: cued !== before, hasGrid: old != null, grid: fresh && { old: old!, fresh }, text: changeSong(cued, { size: isBlocked ? undefined : size, grid: fresh ?? undefined }) };
}

/** Seconds. Smaller differences come only from the rounding of VirtualDJ. */
const SAME_PLACE = 0.0005;
const SAME_PERIOD = 0.000001;

/**
 * The beat grid of Musicky as VirtualDJ writes it: with its bar 1 near the old one, because VirtualDJ can start in the middle of the song.
 * Null when both are the same, so a beat grid that came from VirtualDJ goes back without a change.
 */
function gridFor({ period, firstDownbeat }: Grid, old: BeatGrid): BeatGrid | null {
  const bar = period * 4;
  const phase = firstDownbeat + Math.round((old.phase - firstDownbeat) / bar) * bar;
  return Math.abs(period - old.period) < SAME_PERIOD && Math.abs(phase - old.phase) < SAME_PLACE ? null : { period, phase };
}

/** The work of Musicky and the size of the file now, by real path. */
export type OwnSongs = Map<string, OwnWork & { size: number }>;

/** What an undo does with a file that VirtualDJ saved after the export: only the work of Musicky goes away. Null when the file belongs to the person now. */
export function withoutExport(path: string, now: string, before: string, lists: string[], songs: OwnSongs): string | null {
  switch (basename(path)) {
    case DATABASE: {
      if (!isComplete(now)) return null;
      const old = new Map(findSongs(before).map((place) => [place.path, before.slice(place.from, place.to)]));
      const changes = placesByFile(now).flatMap((place) => {
        const own = songs.get(place.real);
        return own ? [{ place, text: withOldWork(now.slice(place.from, place.to), old.get(place.path) ?? '', own) }] : [];
      });
      return replaceSongs(now, changes, []);
    }
    case ORDER: {
      const known = before.split(/\r?\n/);
      const gone = lists.filter((name) => !known.includes(name) && readText(join(dirname(path), `${name}.vdjfolder`)) == null);
      return now.replace(/[^\n]*\n?/g, (line) => (gone.includes(line.trimEnd()) ? '' : line));
    }
    default:
      return null;
  }
}

/** The song with the cues and the beat grid that it had before the export. A beat grid that the person changed in VirtualDJ later stays. */
function withOldWork(song: string, old: string, { cues, grids, size }: OwnWork & { size: number }): string {
  const isNear = (a: number, b: number) => Math.abs(a - b) < 0.005;
  const before = factsOf(old);
  const { grid } = factsOf(song);
  const isOurs = grid && grids.some((g) => Math.abs(g.period - grid.period) < 2 * SAME_PERIOD && isNear(g.phase, grid.phase));
  const wanted = before.cues.filter((cue) => cues.some((known) => known.name === cue.name && isNear(known.time, cue.time)));
  return changeSong(song, { size, cues: { wanted, ours: cues }, grid: (isOurs && before.grid) || undefined });
}

const safeName = (name: string) =>
  // eslint-disable-next-line no-control-regex
  name.replace(/[\0-\x1f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trim() || 'Musicky';

/** The name with a number when the person has a list with this name. */
function freeListName(dir: string, wanted: string, isOurs: VirtualDjWish['isOurList']): string {
  for (let n = 1; ; n++) {
    const name = n === 1 ? wanted : `${wanted} ${n}`;
    const list = readText(listFile(dir, name));
    if (list == null || isOurs(name, pathsInList(list))) return name;
  }
}

// ---- Files ----

const DATABASE = 'database.xml';
const LISTS = 'MyLists';
const ORDER = 'order';
const listFile = (dir: string, name: string) => join(dir, LISTS, `${name}.vdjfolder`);

function readBytes(path: string): Buffer | null {
  try {
    return readFileSync(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

const readText = (path: string) => readBytes(path)?.toString() ?? null;

const isComplete = (database: string) => database.includes('</VirtualDJ_Database>');

/** VirtualDJ can be in the middle of a save. Then the file has no end. */
function readDatabase(dir: string): string | null {
  const bytes = readBytes(join(dir, DATABASE));
  if (!bytes) return null;
  const database = bytes.toString();
  if (!isComplete(database) || !Buffer.from(database).equals(bytes)) throw new UserError(said('server_collection_incomplete'), 500);
  return database;
}

interface FilePlace extends SongPlace {
  /** The path of the file on the disk: links resolved, letters as the disk writes them. */
  real: string;
}

/** macOS can write a letter with an accent in two ways. */
const isSamePath = (a: string, b: string) => a.normalize() === b.normalize();

/** The disk is slow, so each folder is read one time. */
function placesByFile(database: string): FilePlace[] {
  const folders = new Map<string, { real: string; names: Map<string, string> }>();
  const look = (dir: string) => {
    try {
      const real = realpathSync.native(dir);
      return { real, names: new Map(readdirSync(real).map((name) => [name.normalize(), name])) };
    } catch {
      return { real: dir, names: new Map<string, string>() };
    }
  };
  return findSongs(database).map((place) => {
    if (!place.path.startsWith('/')) return { ...place, real: place.path };
    const dir = dirname(place.path);
    const name = basename(place.path);
    const folder = folders.get(dir) ?? look(dir);
    folders.set(dir, folder);
    return { ...place, real: join(folder.real, folder.names.get(name.normalize()) ?? name) };
  });
}
