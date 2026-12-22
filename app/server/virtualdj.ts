import { execFile } from 'node:child_process';
import { readdirSync, readFileSync, realpathSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { cuesOf, findSongs, keyOf, listOf, newSong, pathsInList, replaceSongs, withCues, type Cue, type NewSong, type SongCue, type SongPlace } from './virtualdjXml';

export { sectionCues, type Cue } from './virtualdjXml';

/** What Musicky reads from the VirtualDJ collection for one file. */
export interface VirtualDjSong {
  path: string;
  /** As VirtualDJ writes it, such as "F#m". */
  key: string | null;
  cues: SongCue[];
}

/** The songs of database.xml, by real path (links resolved). An empty map when VirtualDJ is not on this computer. Fails when the file is not complete. */
export function readCollection(dir: string): Map<string, VirtualDjSong> {
  const database = readDatabase(dir) ?? '';
  const songs = new Map<string, VirtualDjSong>();
  for (const { path, real, from, to } of placesByFile(database)) {
    const text = database.slice(from, to);
    // Old lists can add a file a second time with a detour in its path. The direct path wins.
    if (!songs.has(real) || path === real) songs.set(real, { path: real, key: keyOf(text), cues: cuesOf(text) });
  }
  return songs;
}

/** Is the VirtualDJ app open? It writes its database when it closes, so Musicky must not write while it is open. */
export function isVirtualDjOpen(): Promise<boolean> {
  const NOT_FOUND = 1;
  return new Promise((resolve) => execFile('pgrep', ['-x', 'VirtualDJ'], (error) => resolve(error?.code !== NOT_FOUND)));
}

/** The VirtualDJ files that an export can change, as they are now. */
export interface VirtualDjFiles {
  dir: string;
  database: string;
  places: FilePlace[];
  listName: string;
  list: string | null;
  order: string | null;
}

export interface SongWish extends NewSong {
  cues: Cue[];
  /** Cues that Musicky wrote before. */
  ours: Pick<Cue, 'name' | 'time'>[];
}

export interface FileChange {
  path: string;
  before: string | null;
  after: string;
}

export interface VirtualDjChange {
  /** For each wish, in the same order. */
  songs: { added: boolean; cues: boolean; place: boolean }[];
  /** Only the files that differ. */
  files: FileChange[];
}

/** Null when VirtualDJ is not on this computer. */
export function readVirtualDj(dir: string, listName: string): VirtualDjFiles | null {
  const database = readDatabase(dir);
  if (database == null) return null;
  return { dir, database, places: placesByFile(database), listName, list: readText(listFile(dir, listName)), order: readText(join(dir, LISTS, ORDER)) };
}

/** Calculate the new VirtualDJ files for these songs. It writes nothing. */
export function changeVirtualDj(files: VirtualDjFiles, wishes: SongWish[], targets: { cues: boolean; list: boolean }, now: Date): VirtualDjChange {
  const { dir, database, places, listName, list, order } = files;
  const songs = wishes.map((wish) => {
    const known = places.filter((p) => p.real === wish.path);
    const text = (old: string) => (targets.cues ? withCues(old, wish.cues, wish.ours) : old);
    const changes = known.map((place) => ({ place, before: database.slice(place.from, place.to) })).map((c) => ({ ...c, text: text(c.before) }));
    const main = changes.find((c) => c.place.path === c.place.real) ?? changes[0];
    return {
      path: main?.place.path ?? wish.path,
      text: main?.text ?? text(newSong(wish, Math.floor(now.getTime() / 1000))),
      added: !main,
      changes: changes.filter((c) => c.text !== c.before),
    };
  });
  const nextDatabase = replaceSongs(database, songs.flatMap((s) => s.changes), songs.filter((s) => s.added).map((s) => s.text));

  const placesBefore = pathsInList(list ?? '');
  const isLast = (i: number) => i === songs.length - 1;
  const moved = songs.map((s, i) => targets.list && (placesBefore[i] !== s.path || (isLast(i) && placesBefore.length > songs.length)));
  const nextList = moved.includes(true) ? listOf(songs.map((s) => s.text)) : list;
  const isInOrder = order == null || order.split(/\r?\n/).includes(listName);
  const nextOrder = !targets.list || !songs.length || isInOrder ? order : `${order.replace(/([^\n])$/, '$1\n')}${listName}\n`;

  const all = [
    { path: join(dir, DATABASE), before: database, after: nextDatabase },
    { path: listFile(dir, listName), before: list, after: nextList },
    { path: join(dir, LISTS, ORDER), before: order, after: nextOrder },
  ];
  return {
    songs: songs.map((s, i) => ({ added: s.added, cues: targets.cues && (s.added || s.changes.length > 0), place: moved[i] })),
    files: all.filter((f): f is FileChange => f.after != null && f.after !== f.before),
  };
}

/** A name that is safe as a file name. `isOurs` says if Musicky made the list with this name. A list of the person stays as it is. */
export function chooseListName(dir: string, wanted: string, isOurs: (name: string) => boolean): string {
  // eslint-disable-next-line no-control-regex
  const base = wanted.replace(/[\0-\x1f/\\:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trim() || 'Musicky';
  for (let n = 1; ; n++) {
    const name = n === 1 ? base : `${base} ${n}`;
    if (isOurs(name) || readText(listFile(dir, name)) == null) return name;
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

/** VirtualDJ can be in the middle of a save. Then the file has no end. */
function readDatabase(dir: string): string | null {
  const bytes = readBytes(join(dir, DATABASE));
  if (!bytes) return null;
  const database = bytes.toString();
  const complete = database.includes('</VirtualDJ_Database>') && Buffer.from(database).equals(bytes);
  if (!complete) throw new Error('The collection file of VirtualDJ is not complete. Musicky did not change it.');
  return database;
}

interface FilePlace extends SongPlace {
  /** The path of the file on the disk: links resolved, letters as the disk writes them. */
  real: string;
}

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
