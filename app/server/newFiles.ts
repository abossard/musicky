import { existsSync } from 'node:fs';
import { readdir, readFile, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import { chosenBy } from '../core/folderChoice';
import type { FolderChoice, NewFiles } from '../core/types';

const isIn = (path: string, folder: string) => path.startsWith(`${folder}/`);
/** macOS can write a letter with an accent in two ways. */
const sameLetters = (path: string) => path.normalize('NFC');
const readJson = <T>(path: string, instead: T): Promise<T> => readFile(path, 'utf8').then((text) => JSON.parse(text) as T, () => instead);

/** This folder of the home belongs to the programs, and macOS asks the person about most folders in it. The person can choose a folder inside it. */
export const PROGRAMS = join(homedir(), 'Library');
/** The home folder, the folders around it, a full disk, and the folder of the programs: too many files to look at all of them without a wish of the person. */
export const isLarge = (folder: string, home = homedir()) => folder === home || isIn(home, folder) || dirname(folder) === '/' || folder === PROGRAMS;

/**
 * The folders where new music can be: each folder with a track. When two or more folders in one folder have tracks, all of this
 * folder, so a folder for a new month counts too. The home folder and the folders around it are too large for that.
 */
export function musicFolders(tracks: string[], home = homedir()): string[] {
  const inside = new Map<string, Set<string>>();
  for (const track of tracks) {
    for (let folder = dirname(track); folder !== dirname(folder); folder = dirname(folder)) {
      const around = dirname(folder);
      inside.set(around, (inside.get(around) ?? new Set()).add(folder));
    }
  }
  const shared = [...inside].filter(([folder, folders]) => folders.size > 1 && !isLarge(folder, home)).map(([folder]) => folder);
  const all = [...new Set([...shared, ...tracks.map(dirname)])];
  return all.filter((folder) => !all.some((other) => isIn(folder, other)));
}

const trackPaths = async (analysisDir: string) => {
  const index = await readJson<Record<string, { path: string }>>(join(analysisDir, 'index.json'), {});
  return { index, paths: Object.values(index).map((track) => track.path) };
};

/** The folder where the person has the music. The choice of a new folder starts there. */
export const mainFolder = async (analysisDir: string): Promise<string | undefined> => musicFolders((await trackPaths(analysisDir)).paths)[0];

type IsKnown = (path: string) => boolean;

/** The note of the analysis is about the file as it is now. A file that changed since then can be a different track. */
async function isAsNoted(path: string, [size, modified]: [number, number, string]) {
  const state = await stat(path, { bigint: true }).catch(() => null);
  return state != null && Number(state.size) === size && Number(state.mtimeNs) === modified;
}

/** A track of the library is known, and so is a second copy of it: the analysis left a note about it. When the first file is gone, the copy can take its place. */
export async function knownFiles(analysisDir: string): Promise<IsKnown> {
  const { index, paths } = await trackPaths(analysisDir);
  const isThere = (id: string) => index[id] != null && existsSync(index[id].path);
  const notes = await readJson<Record<string, [size: number, modified: number, sha256: string]>>(join(analysisDir, 'file-notes.json'), {});
  const copies = await Promise.all(Object.entries(notes).map(async ([path, note]) => (isThere(note[2].slice(0, 16)) && (await isAsNoted(path, note)) ? [path] : [])));
  const known = new Set([...paths, ...copies.flat()].map(sameLetters));
  return (path) => known.has(sameLetters(path));
}

/** The MP3 files directly in one folder. */
interface FolderFiles {
  path: string;
  mp3s: number;
  /** The ones that Musicky does not know yet. */
  fresh: number;
  isLocked: boolean;
}

const AT_ONCE = 64;

/**
 * Looks into a folder and the folders inside it, the near ones first. This only lists. It opens no file and follows no link.
 * After the signal it reads no more folders, so `all` is false when some are left. It always reads the first folder.
 */
export async function lookThrough(root: string, isKnown: IsKnown, signal?: AbortSignal, enters: (folder: string) => boolean = () => true): Promise<{ folders: FolderFiles[]; all: boolean }> {
  const place = await realpath(root).catch(() => root);
  const found: FolderFiles[] = [];
  async function look(path: string): Promise<string[]> {
    const entries = await readdir(path, { withFileTypes: true }).catch(() => null);
    const shown = (entries ?? []).filter(({ name }) => !name.startsWith('.'));
    const mp3s = shown.filter((entry) => /\.mp3$/i.test(entry.name) && !entry.isDirectory());
    const fresh = mp3s.filter(({ name }) => !isKnown(join(place, relative(root, path), name)));
    found.push({ path, mp3s: mp3s.length, fresh: fresh.length, isLocked: !entries });
    return shown.filter((entry) => entry.isDirectory()).map(({ name }) => join(path, name)).filter((folder) => folder !== PROGRAMS && enters(folder));
  }
  let open = [root];
  do {
    const inside = await Promise.all(open.slice(0, AT_ONCE).map(look));
    open = [...open.slice(AT_ONCE), ...inside.flat()];
  } while (open.length && !signal?.aborted);
  return { folders: found, all: !open.length };
}

/** The new files beside the known tracks. */
export async function findNewFiles(analysisDir: string): Promise<NewFiles> {
  const isKnown = await knownFiles(analysisDir);
  const roots = musicFolders((await trackPaths(analysisDir)).paths);
  const found = await Promise.all(roots.map(async (root) => {
    const { folders } = await lookThrough(root, isKnown);
    return folders.filter(({ fresh }) => fresh).map(({ path, fresh }) => ({ name: relative(root, path) || basename(root), path, files: fresh }));
  }));
  const folders = found.flat().sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true }));
  return { files: folders.reduce((sum, folder) => sum + folder.files, 0), folders };
}

/** For each folder that the person chose: the folders with new files in it, and how many. What the person took out is not there. */
export async function newFilesIn(analysisDir: string, choice: FolderChoice, signal?: AbortSignal): Promise<{ chosen: string; places: { path: string; files: number }[] }[]> {
  const isKnown = await knownFiles(analysisDir);
  return Promise.all(choice.folders.map(async (chosen) => {
    const { folders } = await lookThrough(chosen, isKnown, signal, (folder) => chosenBy(choice, folder) === chosen);
    return { chosen, places: folders.filter(({ fresh }) => fresh).map(({ path, fresh }) => ({ path, files: fresh })) };
  }));
}
