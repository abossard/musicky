import { readdir, readFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, relative } from 'node:path';
import type { NewFiles } from '../core/types';

const isIn = (path: string, folder: string) => path.startsWith(`${folder}/`);
/** macOS can write a letter with an accent in two ways. */
const sameLetters = (path: string) => path.normalize('NFC');
const readJson = <T>(path: string, instead: T): Promise<T> => readFile(path, 'utf8').then((text) => JSON.parse(text) as T, () => instead);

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
  const isLarge = (folder: string) => folder === home || isIn(home, folder) || dirname(folder) === '/';
  const shared = [...inside].filter(([folder, folders]) => folders.size > 1 && !isLarge(folder)).map(([folder]) => folder);
  const all = [...new Set([...shared, ...tracks.map(dirname)])];
  return all.filter((folder) => !all.some((other) => isIn(folder, other)));
}

const trackPaths = async (analysisDir: string) => {
  const index = await readJson<Record<string, { path: string }>>(join(analysisDir, 'index.json'), {});
  return { ids: new Set(Object.keys(index)), paths: Object.values(index).map((track) => track.path) };
};

/** The folder where the person has the music. The choice of a new folder starts there. */
export const mainFolder = async (analysisDir: string): Promise<string | undefined> => musicFolders((await trackPaths(analysisDir)).paths)[0];

/** The MP3 files beside the known tracks that have no analysis. A second copy of a track is not new: the analysis left a note about it. This only lists. */
export async function findNewFiles(analysisDir: string): Promise<NewFiles> {
  const { ids, paths } = await trackPaths(analysisDir);
  const notes = await readJson<Record<string, [size: number, modified: number, sha256: string]>>(join(analysisDir, 'files.json'), {});
  const copies = Object.entries(notes).filter(([, [, , sha256]]) => ids.has(sha256.slice(0, 16))).map(([path]) => path);
  const known = new Set([...paths, ...copies].map(sameLetters));

  const found = new Map<string, NewFiles['folders'][number]>();
  for (const root of musicFolders(paths)) {
    const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(() => []);
    for (const { name, parentPath: path } of entries) {
      if (!/\.mp3$/i.test(name) || name.startsWith('.') || known.has(sameLetters(join(path, name)))) continue;
      const folder = found.get(path) ?? { name: relative(root, path) || basename(root), path, files: 0 };
      folder.files++;
      found.set(path, folder);
    }
  }
  return { files: [...found.values()].reduce((sum, folder) => sum + folder.files, 0), folders: [...found.values()].sort((a, b) => b.name.localeCompare(a.name, 'en', { numeric: true })) };
}
