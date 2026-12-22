import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hashOf, replaceFile } from './files';
import { replaceTag } from './mp3';

/** One write that an undo can take back. */
interface Entry {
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
