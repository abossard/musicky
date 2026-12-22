import { spawn, type ChildProcess } from 'node:child_process';
import { join } from 'node:path';
import { build } from 'vite';
import { prepareLibrary } from './make-library';

/**
 * Builds the web app and starts one real server for each argument "<name>:<port>".
 * Each server has its own fresh copy of the test library in .work/e2e/<name>, never a folder of the person.
 */
const root = join(import.meta.dirname, '../../..');
await build({ root: join(root, 'app/web'), configFile: join(root, 'vite.config.ts'), logLevel: 'warn' });

const servers: ChildProcess[] = [];
const stop = () => servers.forEach((server) => server.kill());
for (const [name, port] of process.argv.slice(2).map((argument) => argument.split(':'))) {
  const { env } = await prepareLibrary(join(root, '.work/e2e', name));
  const server = spawn(process.execPath, ['--import', 'tsx', 'app/server/main.ts'], { cwd: root, stdio: 'inherit', env: { ...process.env, ...env, NODE_ENV: 'production', PORT: port } });
  servers.push(server.on('exit', stop));
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, stop);
