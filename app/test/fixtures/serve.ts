import { spawn, type ChildProcess } from 'node:child_process';
import { glob } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { build } from 'vite';
import { splitArtists } from '../../core/names';
import { readFileName } from '../../server/trackImport';
import { prepareLibrary } from './real-library';
import { startServices, type KnownSong } from './services';

/**
 * Builds the web app and starts one real server for each argument "<name>:<port>".
 * Each server has its own fresh copy of the real test library in .work/e2e/<name>, never a folder of the person.
 */
const root = join(import.meta.dirname, '../../..');
await build({ root: join(root, 'app/web'), configFile: join(root, 'vite.config.ts'), logLevel: 'warn' });

const servers: ChildProcess[] = [];
const services = await startServices();
function stop() {
  servers.forEach((server) => server.kill());
  void services.close();
}

/** The songs, as the names of their files say them. */
async function songsIn(music: string): Promise<KnownSong[]> {
  const files: string[] = [];
  for await (const file of glob('**/*.mp3', { cwd: music })) files.push(file);
  return files.map((file) => {
    const { artist, title } = readFileName(basename(file));
    return { artists: splitArtists(artist).filter((part) => part.role).map((part) => part.text), title };
  });
}

for (const [name, port] of process.argv.slice(2).map((argument) => argument.split(':'))) {
  const { env, music } = await prepareLibrary(join(root, '.work/e2e', name));
  services.know(await songsIn(music));
  const server = spawn(process.execPath, ['--import', 'tsx', 'app/server/main.ts'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env, ...services.env, NODE_ENV: 'production', PORT: port } });
  servers.push(server.on('exit', stop));
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
