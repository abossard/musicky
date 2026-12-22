import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hashOf, removeLeftover, replaceFile } from './files';
import { replaceTag } from './mp3';

/** One write that an undo can take back. */
export interface Entry {
  /** Track, or the name of the program for its own files. */
  id: string;
  path: string;
  /** For an MP3 file only the tag changes, so only the tag is in the backup. */
  part: 'tag' | 'file';
  /** File in the backup folder with the bytes from before. Null when there was no file. */
  before: string | null;
  /** Hash of the bytes after the write. */
  after: string;
}

export interface Write {
  id: string;
  path: string;
  part: Entry['part'];
  before: Buffer | null;
  after: Buffer;
}

const JOURNAL = 'journal.jsonl';
const put = (entry: Pick<Entry, 'path' | 'part'>, expected: string | null, bytes: Buffer | null) =>
  entry.part === 'tag' ? replaceTag(entry.path, expected, bytes ?? Buffer.alloc(0)) : replaceFile(entry.path, expected, bytes);

/** Saves the old bytes and a line in the journal, then writes. So an undo is possible also after a crash. */
export async function writeWithBackup(folder: string, { id, path, part, before, after }: Write): Promise<void> {
  await mkdir(folder, { recursive: true });
  const saved = before && `${hashOf(Buffer.from(path)).slice(0, 16)}.${part}`;
  if (before && saved) await writeFile(join(folder, saved), before, { flush: true });
  const entry: Entry = { id, path, part, before: saved, after: hashOf(after) };
  await appendFile(join(folder, JOURNAL), `${JSON.stringify(entry)}\n`, { flush: true });
  await put(entry, before && hashOf(before), after);
}

export async function readBackup(folder: string): Promise<Entry[]> {
  const journal = await readFile(join(folder, JOURNAL), 'utf8').catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return '';
    throw error;
  });
  return journal.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Entry);
}

/** Put the bytes from before the write back. Refuses when a different program changed the file after the write. */
export async function putBack(folder: string, entry: Entry): Promise<void> {
  await put(entry, entry.after, entry.before ? await readFile(join(folder, entry.before)) : null);
}

/** Undo for a file that a different program saved after the write. `change` takes only the work of Musicky out of it, or gives null to leave the file. The backup keeps the file as it was. */
export async function repair(folder: string, entry: Entry, change: (now: string, before: string) => string | null): Promise<boolean> {
  if (entry.part !== 'file' || !entry.before) return false;
  const now = await readFile(entry.path);
  const next = change(now.toString(), (await readFile(join(folder, entry.before))).toString());
  if (next == null) return false;
  await writeFile(join(folder, `${entry.before}.later`), now, { flush: true });
  await replaceFile(entry.path, hashOf(now), Buffer.from(next));
  return true;
}

/** Remove the copies beside the files of this backup. Only a crash leaves them. */
export async function removeLeftovers(folder: string): Promise<void> {
  for (const { path } of await readBackup(folder)) await removeLeftover(path);
}
