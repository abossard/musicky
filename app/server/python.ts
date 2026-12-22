import { spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { request, type IncomingMessage } from 'node:http';
import { createInterface } from 'node:readline';
import { text } from 'node:stream/consumers';
import { UserError } from './userError';

/** The Python service. It starts with the first request. When it dies, the next request starts it again. */
export interface PythonService {
  request<R>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<R>;
  close(): Promise<void>;
}

const START_LIMIT = 120_000;
const STOP_LIMIT = 4_000;

const NOT_READY = 'The analysis part of Musicky is not ready. Run npm run setup:analysis, then try again.';
const NO_PROGRAM = 'Musicky needs the program uv for the analysis. Install uv. Run npm run setup:analysis, then try again.';
const SLOW = 'The analysis part of Musicky did not start in two minutes. Try again.';
const DEAD = 'The analysis part of Musicky stopped. Try again.';

const failure = (message: string) => new UserError(message, 503);

interface Process {
  child: ChildProcess;
  port: Promise<number>;
}

/** The service prints {"port": n} when it is ready. All other lines come from the libraries that it uses. The service stops when its input closes, so it cannot outlive Musicky. */
function launch([program, ...args]: string[]): Process {
  const child = spawn(program, args, { stdio: ['pipe', 'pipe', 'inherit'] });
  child.stdin!.on('error', () => {});
  const port = new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(failure(SLOW));
      child.kill();
    }, START_LIMIT);
    const refuse = (message: string) => {
      clearTimeout(timer);
      reject(failure(message));
    };
    child.once('error', (error: NodeJS.ErrnoException) => refuse(error.code === 'ENOENT' ? NO_PROGRAM : NOT_READY));
    child.once('exit', () => refuse(NOT_READY));
    createInterface({ input: child.stdout! }).on('line', (line) => {
      const found = /^\{"port": *(\d+)\}$/.exec(line);
      if (!found) return;
      clearTimeout(timer);
      resolve(Number(found[1]));
    });
  });
  return { child, port };
}

const isAlive = ({ child }: Process) => child.pid !== undefined && child.exitCode === null && child.signalCode === null;

async function end(process: Process) {
  if (!isAlive(process)) return;
  const gone = once(process.child, 'exit');
  process.child.stdin!.end();
  const force = setTimeout(() => process.child.kill('SIGKILL'), STOP_LIMIT);
  await gone;
  clearTimeout(force);
}

interface Answer {
  status: number;
  body: string;
}

/** Not with fetch: when the service dies during the connection, fetch throws where nobody can catch it, and Musicky ends. */
async function ask({ port }: Process, method: string, path: string, body: unknown): Promise<Answer> {
  const asked = request({ host: '127.0.0.1', port: await port, method, path, headers: { 'content-type': 'application/json' } });
  const answered = once(asked, 'response') as Promise<[IncomingMessage]>;
  asked.end(body === undefined ? undefined : JSON.stringify(body));
  const [response] = await answered;
  return { status: response.statusCode!, body: await text(response) };
}

export function createPythonService(command: string[]): PythonService {
  let current: Process | null = null;
  let closed = false;

  function alive(): Process {
    if (closed) throw failure(DEAD);
    if (!current || !isAlive(current)) current = launch(command);
    return current;
  }

  /** Ask once more when the connection breaks. This is safe because each request can run two times. */
  async function response(method: string, path: string, body: unknown): Promise<Answer> {
    const used = alive();
    try {
      return await ask(used, method, path, body);
    } catch (error) {
      if (error instanceof UserError) throw error;
    }
    await end(used);
    try {
      return await ask(alive(), method, path, body);
    } catch (error) {
      throw error instanceof UserError ? error : failure(DEAD);
    }
  }

  return {
    async request<R>(method: 'GET' | 'POST', path: string, body?: unknown) {
      const answer = await response(method, path, body);
      const data = answer.body ? JSON.parse(answer.body) : null;
      if (answer.status >= 400) throw new UserError(data?.message ?? DEAD, answer.status);
      return data as R;
    },
    async close() {
      closed = true;
      if (current) await end(current);
    },
  };
}
