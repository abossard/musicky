import { mkdir, readdir, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

/** A folder with files that Musicky can make again at any time. Its size has a limit. */
export interface FileCache {
  /** The path of the file with this name. The first call makes its content. Calls at the same time share the work. */
  get(name: string, make: () => Promise<Buffer>): Promise<string>;
}

export function createFileCache(folder: string, limit: number): FileCache {
  const running = new Map<string, Promise<string>>();
  /** Bytes in the folder. Null until the first new file. */
  let total: number | null = null;

  /** Deletes the files that nobody used for the longest time, until a quarter of the space is free. So this work is rare. */
  async function clean() {
    const files = await Promise.all((await readdir(folder)).map(async (name) => ({ path: join(folder, name), ...(await stat(join(folder, name))) })));
    total = files.reduce((sum, f) => sum + f.size, 0);
    if (total <= limit) return;
    for (const file of files.sort((a, b) => a.mtimeMs - b.mtimeMs)) {
      if (total <= limit * 0.75) return;
      await rm(file.path, { force: true });
      total -= file.size;
    }
  }

  async function add(file: string, make: () => Promise<Buffer>) {
    const content = await make();
    await mkdir(folder, { recursive: true });
    await writeFile(`${file}.part`, content);
    await rename(`${file}.part`, file);
    if (total == null || (total += content.length) > limit) await clean();
    return file;
  }

  return {
    async get(name, make) {
      const file = join(folder, name);
      const now = new Date();
      if (await utimes(file, now, now).then(() => true, () => false)) return file;
      if (!running.has(file)) running.set(file, add(file, make).finally(() => running.delete(file)));
      return running.get(file)!;
    },
  };
}
