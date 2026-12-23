import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import type { FolderCount, FolderListing } from '../core/types';
import { isLarge, knownFiles, lookThrough, PROGRAMS } from './newFiles';
import { said } from '../core/said';
import { UserError } from './userError';

const inOrder = new Intl.Collator('en', { numeric: true });
/** The person sees the folders after this time, in milliseconds, also when Musicky did not count all files. */
const TIME_TO_COUNT = 400;

function explain(error: NodeJS.ErrnoException, path: string): Error {
  const name = basename(path) || path;
  if (error.code === 'ENOENT') return new UserError(said('server_folder_not_found', { name }), 404);
  if (error.code === 'ENOTDIR') return new UserError(said('server_not_a_folder', { name }));
  if (error.code === 'EACCES' || error.code === 'EPERM') {
    return new UserError(said('server_folder_no_permission', { name }), 403);
  }
  return error;
}

type Count = Pick<FolderCount, 'mp3s' | 'fresh' | 'all'>;
const sum = (counts: Count[]): Count => ({
  mp3s: counts.reduce((all, { mp3s }) => all + mp3s, 0),
  fresh: counts.reduce((all, { fresh }) => all + fresh, 0),
  all: counts.every(({ all }) => all),
});

const closedFor = (path: string) => (path === PROGRAMS ? ('programs' as const) : undefined);

/** The folders inside a folder, with the number of MP3 files in each. In a large folder, Musicky counts only the files directly in each. This only lists. It does not open a file. */
export async function listFolder(analysisDir: string, wanted = join(homedir(), 'Music')): Promise<FolderListing> {
  if (!isAbsolute(wanted)) throw new UserError(said('server_full_path'));
  const path = normalize(join(wanted, '.'));
  const entries = await readdir(path, { withFileTypes: true }).catch((error) => {
    throw explain(error, path);
  });
  const isKnown = await knownFiles(analysisDir);
  const signal = isLarge(path) ? AbortSignal.abort() : AbortSignal.timeout(TIME_TO_COUNT);
  const inside = await Promise.all(
    entries.filter(({ name }) => !name.startsWith('.')).map(async (entry) => {
      const folder = join(path, entry.name);
      if (!entry.isDirectory() && !(entry.isSymbolicLink() && (await stat(folder).catch(() => null))?.isDirectory())) return [];
      const { folders, all } = await lookThrough(folder, isKnown, signal);
      return [{ name: entry.name, path: folder, closed: folders[0].isLocked ? ('permission' as const) : closedFor(folder), ...sum(folders.map((found) => ({ ...found, all }))) }];
    }),
  );
  const folders = inside.flat().sort((a, b) => inOrder.compare(a.name, b.name));
  const { folders: [own] } = await lookThrough(path, isKnown, AbortSignal.abort());
  return { path, parent: dirname(path) === path ? null : dirname(path), closed: closedFor(path), ...sum([{ ...own, all: true }, ...folders]), folders };
}
