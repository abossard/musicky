import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import type { Stats } from 'node:fs';
import { mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';

/** The file is not as Musicky expects it, so Musicky did not touch it. */
export class ChangedError extends Error {
  constructor() {
    super('A different program changed this file at the same time. Try again.');
  }
}

export const hashOf = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

const run = promisify(execFile);

/** The copy of macOS, because the one of Node loses the extended attributes, such as the tags of the Finder. */
const cloneFile = (from: string, to: string) =>
  run('/bin/cp', ['-c', '-p', from, to]).catch(() => {
    throw new Error('Musicky cannot make a copy next to this file. Look at the free space and the rights of its folder.');
  });

const temporaryNear = (path: string) => join(dirname(path), `.musicky-${randomUUID()}.tmp`);
const differs = (a: Stats, b: Stats) => a.size !== b.size || a.mtimeMs !== b.mtimeMs || a.ino !== b.ino;

/**
 * Change a clone of the file, then let the clone take the place of the file in one step.
 * The clone keeps the rights and the extended attributes. When `change` fails, the file stays as it was.
 */
export async function changeFile(path: string, change: (clone: string) => Promise<void>): Promise<void> {
  const target = await realpath(path);
  const clone = temporaryNear(target);
  const before = await stat(target);
  try {
    await cloneFile(target, clone);
    await change(clone);
    if (differs(before, await stat(target))) throw new ChangedError();
    await rename(clone, target);
  } finally {
    await rm(clone, { force: true });
  }
}

const readOrNull = (path: string) =>
  readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });

/** Give a whole file new content. `expected` is the hash of the content now. Null stands for "no file" on both sides. */
export async function replaceFile(path: string, expected: string | null, content: Buffer | null): Promise<void> {
  const now = await readOrNull(path);
  if (now === content || (now && content?.equals(now))) return;
  if ((now && hashOf(now)) !== expected) throw new ChangedError();
  if (!content) return rm(path, { force: true });
  if (now) {
    return changeFile(path, async (clone) => {
      const file = await open(clone, 'w');
      try {
        await file.writeFile(content);
        await file.sync();
      } finally {
        await file.close();
      }
    });
  }
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content, { flag: 'wx', flush: true });
}
