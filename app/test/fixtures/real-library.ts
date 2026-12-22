import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, glob, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { readConfig } from '../../server/config';

/**
 * The library for all tests that need music. Everything in it is real: the MP3 files with their tags and covers, the stem files,
 * the analysis, the songs of VirtualDJ, and the questions of the accuracy rounds with the answers of the person.
 *
 * The files in `test-music` say which songs are used. Their data comes from the folders of the person, which are only read.
 * A test always works on its own copy. The repo holds no music, so a computer without these files skips the tests.
 */
export interface TestLibrary {
  music: string;
  home: string;
  analysisDir: string;
  virtualDjDir: string;
  /** The settings that make the server use these folders. */
  env: { MUSICKY_HOME: string; MUSICKY_ANALYSIS_DIR: string; MUSICKY_VIRTUALDJ_DIR: string };
}

const ROOT = join(import.meta.dirname, '../../..');
const CACHE = join(ROOT, '.work/fixtures/real');
const CHOICE = join(ROOT, 'test-music');
const { analysisDir: ANALYSIS, virtualDjDir: VIRTUALDJ, pythonProject } = readConfig({});

/** The reason why the tests with music cannot run here, or null. */
export const noRealMusic = (): string | null =>
  [CHOICE, join(ANALYSIS, 'index.json'), join(VIRTUALDJ, 'database.xml')].map((path) => (existsSync(path) ? null : `There is no ${path.replace(homedir(), '~')}.`)).find(Boolean) ?? null;

const run = promisify(execFile);
/** A clone needs no time and no space, and it keeps all bytes and attributes. */
const clone = (from: string, to: string) => run('/bin/cp', ['-cR', from, to]);
const readJson = async <T>(path: string) => JSON.parse(await readFile(path, 'utf8')) as T;
const save = async (path: string, content: string) => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
};

interface Entry {
  path: string;
}
interface Round {
  round: number;
  probes: { id: string; track: string }[];
}

/** The songs of `test-music`, as the person's analysis knows them. */
async function chooseTracks(): Promise<Map<string, Entry>> {
  const names = new Set<string>();
  for await (const file of glob('**/*.mp3', { cwd: CHOICE })) names.add(basename(file).normalize());
  const index = await readJson<Record<string, Entry>>(join(ANALYSIS, 'index.json'));
  return new Map(Object.entries(index).filter(([, { path }]) => names.has(basename(path).normalize()) && existsSync(path)));
}

/** All real questions about these songs in one round. The second half has no answer yet, so a test can answer. */
async function chooseQuestions(ids: ReadonlySet<string>): Promise<{ round: Round; answers: Record<string, unknown> }> {
  const files: string[] = [];
  for await (const file of glob('round-*.json', { cwd: join(ANALYSIS, 'rounds') })) files.push(file);
  const rounds = await Promise.all(files.sort().map((file) => readJson<Round>(join(ANALYSIS, 'rounds', file))));
  const probes = rounds.flatMap((r) => r.probes).filter((p) => ids.has(p.track));
  const all = await readJson<Record<string, unknown>>(join(ANALYSIS, 'rounds', 'answers.json'));
  const answered = probes.slice(0, Math.floor(probes.length / 2)).filter((p) => p.id in all);
  return { round: { ...rounds[rounds.length - 1], round: 1, probes }, answers: Object.fromEntries(answered.map((p) => [p.id, all[p.id]])) };
}

/** The songs in the database of VirtualDJ, as they are there. VirtualDJ writes the music folder in two ways. */
async function chooseSongs(paths: string[], newPath: (path: string) => string): Promise<string> {
  const xml = await readFile(join(VIRTUALDJ, 'database.xml'), 'utf8');
  const short = (path: string) => path.replace('/Library/CloudStorage/OneDrive-Personal/', '/OneDrive/');
  const wanted = new Map(paths.map((path) => [short(path).normalize(), newPath(path)]));
  const plain = (text: string) => text.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
  const coded = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&apos;').replace(/</g, '&lt;');
  const songs = [...xml.matchAll(/ <Song FilePath="([^"]*)"[\s\S]*?<\/Song> *\r\n/g)].flatMap(([song, file]) => {
    const path = wanted.get(short(plain(file)).normalize());
    return path ? [song.replace(`FilePath="${file}"`, `FilePath="${coded(path)}"`)] : [];
  });
  return `${xml.slice(0, xml.indexOf(' <Song '))}${songs.join('')}</VirtualDJ_Database>\r\n`;
}

/** A job of the real analysis, such as the sound map. */
function analyse(job: string, out: string): Promise<void> {
  return new Promise((done, fail) => {
    const child = spawn('nice', ['-n', '15', 'uv', 'run', '--no-sync', '--project', pythonProject, 'edm-analysis', 'job', job, '--out', out], { stdio: ['pipe', 'ignore', 'inherit'] });
    child.on('error', fail).on('exit', (code) => (code ? fail(new Error(`The job ${job} failed.`)) : done()));
  });
}

/** Collects the real data one time. The analysis makes the sound map and the fine curves, so the first run takes some minutes. */
async function collect(): Promise<void> {
  const made = `${CACHE}.new`;
  await rm(made, { recursive: true, force: true });
  const [music, analysis] = [join(made, 'Music'), join(made, 'analysis')];
  const tracks = await chooseTracks();
  const folderOf = (path: string) => basename(dirname(path));
  const place = (root: string) => (path: string) => join(root, 'Music', folderOf(path), basename(path));
  for (const { path } of tracks.values()) {
    await mkdir(join(music, folderOf(path)), { recursive: true });
    for (const file of [path, `${path}.vdjstems`]) if (existsSync(file)) await clone(file, join(music, folderOf(path)));
  }
  await mkdir(join(analysis, 'final'), { recursive: true });
  const moved = async (file: string, path: string) => save(join(analysis, file), (await readFile(join(ANALYSIS, file), 'utf8')).replaceAll(JSON.stringify(path), JSON.stringify(place(CACHE)(path))));
  for (const [id, { path }] of tracks) {
    await moved(`${id}.json`, path);
    await moved(`final/${id}.json`, path);
    for await (const file of glob(`candidates/*/${id}.json`, { cwd: ANALYSIS })) {
      await mkdir(dirname(join(analysis, file)), { recursive: true });
      await cp(join(ANALYSIS, file), join(analysis, file));
    }
  }
  const { round, answers } = await chooseQuestions(new Set(tracks.keys()));
  await save(join(analysis, 'index.json'), JSON.stringify(Object.fromEntries([...tracks].map(([id, entry]) => [id, { ...entry, path: place(CACHE)(entry.path) }]))));
  await save(join(analysis, 'rounds/round-01.json'), JSON.stringify(round));
  await save(join(analysis, 'rounds/answers.json'), JSON.stringify(answers));
  if (existsSync(join(ANALYSIS, 'confidence-model.json'))) await cp(join(ANALYSIS, 'confidence-model.json'), join(analysis, 'confidence-model.json'));
  await save(join(made, 'VirtualDJ/database.xml'), await chooseSongs([...tracks.values()].map(({ path }) => path), place(CACHE)));
  await save(join(made, 'VirtualDJ/MyLists/order'), '');
  await rm(CACHE, { recursive: true, force: true });
  await rename(made, CACHE);
  await analyse('map', join(CACHE, 'analysis'));
  await analyse('waves', join(CACHE, 'analysis'));
  await save(join(CACHE, 'ready'), '');
}

/** One call of macOS clones the full folder. `cp` makes one call for each file, and that takes half a minute on a busy disk. */
const CLONE_FOLDER = 'import ctypes, os, sys; sys.exit(ctypes.CDLL(None).clonefile(os.fsencode(sys.argv[1]), os.fsencode(sys.argv[2]), 0) != 0)';

/** A fresh, writable copy of the real test library in `targetDir`. */
export async function prepareLibrary(targetDir: string): Promise<TestLibrary> {
  if (!existsSync(join(CACHE, 'ready'))) await collect();
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(dirname(targetDir), { recursive: true });
  await run('python3', ['-c', CLONE_FOLDER, CACHE, targetDir]);
  const root = await realpath(targetDir);
  const [music, home, analysisDir, virtualDjDir] = ['Music', 'home', 'analysis', 'VirtualDJ'].map((name) => join(root, name));
  await mkdir(home);
  // The server takes the places of the files only from these two.
  await Promise.all([join(virtualDjDir, 'database.xml'), join(analysisDir, 'index.json')].map(async (file) => writeFile(file, (await readFile(file, 'utf8')).replaceAll(`${CACHE}/`, `${root}/`))));
  return { music, home, analysisDir, virtualDjDir, env: { MUSICKY_HOME: home, MUSICKY_ANALYSIS_DIR: analysisDir, MUSICKY_VIRTUALDJ_DIR: virtualDjDir } };
}

/** The path of the fine curves of one real track, only to read. */
export async function realCurve(): Promise<string> {
  if (!existsSync(join(CACHE, 'ready'))) await collect();
  for await (const file of glob('waves/*.bin', { cwd: join(CACHE, 'analysis') })) return join(CACHE, 'analysis', file);
  throw new Error('The analysis made no curves.');
}
