import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, normalize } from 'node:path';
import type { FolderListing } from '../core/types';
import { UserError } from './userError';

const inOrder = new Intl.Collator('en', { numeric: true });
const isHidden = (name: string) => name.startsWith('.');
const countMp3s = (names: string[]) => names.filter((name) => !isHidden(name) && /\.mp3$/i.test(name)).length;

function explain(error: NodeJS.ErrnoException, path: string): Error {
  const name = basename(path) || path;
  if (error.code === 'ENOENT') return new UserError(`The folder "${name}" does not exist.`, 404);
  if (error.code === 'ENOTDIR') return new UserError(`"${name}" is not a folder.`);
  if (error.code === 'EACCES' || error.code === 'EPERM') {
    return new UserError(`Musicky has no permission to read "${name}". You can allow it in System Settings, Privacy & Security, Files and Folders.`, 403);
  }
  return error;
}

/** The folders inside a folder, and the number of MP3 files directly inside each. This only lists. It does not open a file. */
export async function listFolder(wanted = join(homedir(), 'Music')): Promise<FolderListing> {
  if (!isAbsolute(wanted)) throw new UserError('Give the full path of the folder.');
  const path = normalize(join(wanted, '.'));
  const entries = await readdir(path, { withFileTypes: true }).catch((error) => {
    throw explain(error, path);
  });
  const inside = await Promise.all(
    entries.filter((entry) => !isHidden(entry.name)).map(async ({ name }) => {
      const folder = join(path, name);
      const isFolder = await stat(folder).then((s) => s.isDirectory(), () => false);
      return isFolder ? [{ name, path: folder, mp3s: countMp3s(await readdir(folder).catch(() => [])) }] : [];
    }),
  );
  return {
    path,
    parent: dirname(path) === path ? null : dirname(path),
    mp3s: countMp3s(entries.map((entry) => entry.name)),
    folders: inside.flat().sort((a, b) => inOrder.compare(a.name, b.name)),
  };
}
