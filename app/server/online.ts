import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from './config';
import type { Database } from './database';
import { createFileCache } from './fileCache';
import type { Ask } from './deezer';

/** The services that Musicky can ask. */
export type Service = 'deezer' | 'wikipedia';

/** Answers from the internet. Only this module sends requests to other computers, and only after the person said yes. */
export interface Online {
  /** Null: the person did not answer yet. */
  allowed(): boolean | null;
  allow(yes: boolean): void;
  /**
   * The answer that is known, else a new one from `find`. Also "there is nothing" is an answer that stays for some time.
   * Undefined: there is no answer, because the person said no or the service does not answer now. The next call can try again.
   */
  ask<T>(service: Service, key: string, find: (ask: Ask) => Promise<T | null>): Promise<T | null | undefined>;
  /** Only the known answer, at once. */
  known<T>(service: Service, key: string): T | null | undefined;
  /** The picture at an address from an answer. Null when nobody can give it now. */
  picture(address: string): Promise<Buffer | null>;
  close(): void;
}

const ADDRESS: Record<Service, string> = { deezer: 'https://api.deezer.com', wikipedia: 'https://en.wikipedia.org' };
/** Nothing about the person or the computer. */
const HEADERS = { 'user-agent': 'Musicky/1.0' };
const DAY = 24 * 60 * 60 * 1000;
const STAYS = { found: 120 * DAY, nothing: 21 * DAY };
/** Deezer permits 50 requests in 5 seconds. Wikipedia wants about one in a second. */
const PAUSE: Record<Service | 'picture', number> = { deezer: 200, wikipedia: 1100, picture: 100 };
/** After an error, the service gets no request for this time. */
const REST = 60_000;
const LONGEST = 10_000;
const LARGEST_PICTURE = 6 * 1024 * 1024;
const PICTURE_SPACE = 256 * 1024 * 1024;

/** One request at a time, with a pause between them. After an error there is a longer pause, and all requests fail at once. */
function createLine(pause: number, stop: AbortSignal) {
  let last: Promise<unknown> = Promise.resolve();
  let closedUntil = 0;
  return function send(address: string): Promise<Response> {
    const turn = last.then(async () => {
      if (Date.now() < closedUntil || stop.aborted) throw new Error('The service rests.');
      const answer = await fetch(address, { headers: HEADERS, signal: AbortSignal.any([stop, AbortSignal.timeout(LONGEST)]) }).catch((error) => {
        closedUntil = Date.now() + REST;
        throw error;
      });
      if (!answer.ok && answer.status !== 404) {
        closedUntil = Date.now() + Math.max(REST, Number(answer.headers.get('retry-after') ?? 0) * 1000);
        throw new Error(`The service answered ${answer.status}.`);
      }
      return answer;
    });
    last = turn.catch(() => {}).then(() => new Promise((done) => setTimeout(done, pause)));
    return turn;
  };
}

const PERMISSION = 'permission';

/** Deezer says "too many requests" in an answer with the status 200. */
const QUOTA = 4;
const isTooMuch = (answer: unknown) => (answer as { error?: { code?: number } } | null)?.error?.code === QUOTA;

export function createOnline(db: Database, config: Config): Online {
  // These answers are a copy that Musicky can get again, so the table is not a part of the migrations.
  db.exec('CREATE TABLE IF NOT EXISTS online (key TEXT PRIMARY KEY, value TEXT NOT NULL, at INTEGER NOT NULL) WITHOUT ROWID');
  const read = db.prepare<[string], { value: string; at: number }>('SELECT value, at FROM online WHERE key = ?');
  const write = db.prepare('INSERT OR REPLACE INTO online (key, value, at) VALUES (?, ?, ?)');
  const pictures = createFileCache(join(config.home, 'online'), PICTURE_SPACE);
  const stop = new AbortController();
  const lines = { deezer: createLine(PAUSE.deezer, stop.signal), wikipedia: createLine(PAUSE.wikipedia, stop.signal), picture: createLine(PAUSE.picture, stop.signal) };
  const addresses = config.services ?? ADDRESS;
  const running = new Map<string, Promise<unknown>>();

  /** A search that still runs when the server closes gets a no. */
  const allowed = () => (db.open ? (JSON.parse(read.get(PERMISSION)?.value ?? 'null') as boolean | null) : false);

  function entry<T>(key: string): { answer: T | null; isOld: boolean } | undefined {
    const row = read.get(key);
    if (!row) return undefined;
    const answer = JSON.parse(row.value) as T | null;
    return { answer, isOld: Date.now() - row.at > (answer === null ? STAYS.nothing : STAYS.found) };
  }

  async function findNew<T>(service: Service, key: string, find: (ask: Ask) => Promise<T | null>) {
    const answer = await find(async (path) => {
      const json = await (await lines[service](addresses[service] + path)).json();
      if (isTooMuch(json)) throw new Error('Too many requests.');
      return json;
    });
    if (db.open) write.run(key, JSON.stringify(answer), Date.now());
    return answer;
  }

  return {
    allowed,
    allow: (yes) => void write.run(PERMISSION, JSON.stringify(yes), Date.now()),
    known: <T>(service: Service, key: string) => entry<T>(`${service} ${key}`)?.answer,
    async ask<T>(service: Service, name: string, find: (ask: Ask) => Promise<T | null>) {
      const key = `${service} ${name}`;
      const known = entry<T>(key);
      if ((known && !known.isOld) || !allowed()) return known?.answer;
      if (!running.has(key)) running.set(key, findNew(service, key, find).finally(() => running.delete(key)));
      // Without an answer, the old one is better than nothing.
      return (running.get(key) as Promise<T | null>).catch(() => known?.answer);
    },
    async picture(address) {
      const make = async () => {
        if (!allowed()) throw new Error('The person did not permit it.');
        const answer = await lines.picture(address);
        const data = Buffer.from(await answer.arrayBuffer());
        if (!answer.ok || !answer.headers.get('content-type')?.startsWith('image/') || data.length > LARGEST_PICTURE) throw new Error('This is not a picture.');
        return data;
      };
      const file = await pictures.get(createHash('sha1').update(address).digest('hex'), make).catch(() => null);
      return file ? readFile(file) : null;
    },
    close: () => stop.abort(),
  };
}
