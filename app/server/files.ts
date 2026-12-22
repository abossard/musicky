import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { renameSync, statSync, type Stats } from 'node:fs';
import { mkdir, open, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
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

/** Always the same name for the same file. So a later start of Musicky can find and remove what a crash left. */
const temporaryNear = (path: string) => join(dirname(path), `.musicky-${hashOf(Buffer.from(path)).slice(0, 16)}.tmp`);
const differs = (a: Stats, b: Stats) => a.size !== b.size || a.mtimeMs !== b.mtimeMs || a.ino !== b.ino;

/** Remove the clone that a crash left beside this file. */
export const removeLeftover = async (path: string) => rm(temporaryNear(await realpath(path).catch(() => path)), { force: true });

/** The disk has only the name and the size of the file. To read it starts a download, which can take for ever. */
export const isOnlyInCloud = ({ size, blocks }: Stats) => size > 0 && blocks === 0;

/**
 * Change a clone of the file, then let the clone take the place of the file in one step.
 * The clone keeps the rights and the extended attributes. When `change` fails, the file stays as it was.
 * `seen` is the state of the file before the first read. When a different program saves the file after that, its save stays.
 */
export async function changeFile(path: string, seen: Stats, change: (clone: string) => Promise<void>): Promise<void> {
  const target = await realpath(path);
  const clone = temporaryNear(target);
  try {
    await rm(clone, { force: true });
    await cloneFile(target, clone);
    await change(clone);
    // Without a pause between the two, so that a save of a different program has no time to come in between.
    if (differs(seen, statSync(target))) throw new ChangedError();
    renameSync(clone, target);
  } finally {
    await rm(clone, { force: true });
  }
}

const orNull = (error: NodeJS.ErrnoException) => {
  if (error.code === 'ENOENT') return null;
  throw error;
};

/** Give a whole file new content. `expected` is the hash of the content now. Null stands for "no file" on both sides. */
export async function replaceFile(path: string, expected: string | null, content: Buffer | null): Promise<void> {
  const seen = await stat(path).catch(orNull);
  const now = await readFile(path).catch(orNull);
  if (now === content || (now && content?.equals(now))) return;
  if ((now && hashOf(now)) !== expected) throw new ChangedError();
  if (!content) return rm(path, { force: true });
  if (seen) {
    return changeFile(path, seen, async (clone) => {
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
