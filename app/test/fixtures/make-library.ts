import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { songCurves } from './curves';
import { CANDIDATES, finalFile, idOf, indexFile, PEAK_RATE, rawFile, type Made } from './analysisFiles';
import { roundFiles } from './roundFiles';
import { GROUPS, SONGS, type Song } from './songs';
import { barSeconds, barsOf, RATE, render } from './synth';
import { databaseXml, listXml } from './virtualDjFiles';

/** A writable library for one test run: music, analysis and VirtualDJ. All of it is invented. */
export interface TestLibrary {
  music: string;
  home: string;
  analysisDir: string;
  virtualDjDir: string;
  /** The settings that make the server use these folders. */
  env: { MUSICKY_HOME: string; MUSICKY_ANALYSIS_DIR: string; MUSICKY_VIRTUALDJ_DIR: string };
}

/** What we know about an MP3 file after we made it. */
type Measured = Pick<Made, 'sha256' | 'loud' | 'peaks'> & { bytes: number };

const CACHE = join(import.meta.dirname, '../../../.work/fixtures');
const CREATORS = ['make-library.ts', 'songs.ts', 'synth.ts'];
const AT_ONCE = 4;
const MEASURED = 'measured.json';

/** Makes a fresh copy of the test library in `targetDir`. The first call makes the music, and needs ffmpeg. */
export async function prepareLibrary(targetDir: string): Promise<TestLibrary> {
  const cache = await makeMusic();
  await rm(targetDir, { recursive: true, force: true });
  await mkdir(targetDir, { recursive: true });
  const root = await realpath(targetDir);
  const [music, home, analysisDir, virtualDjDir] = ['Music', 'home', 'analysis', 'VirtualDJ'].map((name) => join(root, name));

  const measured = JSON.parse(await readFile(join(cache, MEASURED), 'utf8')) as Record<string, Measured>;
  const all = SONGS.map((song): Made => ({ song, path: join(music, song.file), ...measured[song.file] }));
  const bytes = (made: Made) => measured[made.song.file].bytes;
  await Promise.all(all.map(({ song, path }) => mkdir(dirname(path), { recursive: true }).then(() => copyFile(join(cache, song.file), path, constants.COPYFILE_FICLONE))));

  const { round, answers } = roundFiles(all);
  const map = { version: 1, tracks: Object.fromEntries(all.map((made) => [idOf(made), made.song.map])), groups: GROUPS };
  const candidates = Object.entries(CANDIDATES).flatMap(([name, says]) => all.slice(0, 10).map((made) => [`candidates/${name}/${idOf(made)}.json`, says(made)] as const));
  const files = [
    ...all.map((made) => [`${idOf(made)}.json`, rawFile(made)] as const),
    ...all.map((made) => [`final/${idOf(made)}.json`, finalFile(made)] as const),
    ...candidates,
    ['index.json', indexFile(all)] as const,
    ['map.json', map] as const,
    ['rounds/round-01.json', round] as const,
    ['rounds/answers.json', answers] as const,
  ];
  await Promise.all([
    mkdir(home),
    ...files.map(([name, content]) => save(join(analysisDir, name), JSON.stringify(content))),
    ...all.map((made) => save(join(analysisDir, 'waves', `${idOf(made)}.bin`), songCurves(made.song))),
    save(join(virtualDjDir, 'database.xml'), databaseXml(all, bytes)),
    save(join(virtualDjDir, 'MyLists', 'order'), 'Friday warmup\n'),
    save(join(virtualDjDir, 'MyLists', 'Friday warmup.vdjfolder'), listXml(all.filter(({ song }) => song.cues).slice(0, 3), bytes)),
  ]);
  return { music, home, analysisDir, virtualDjDir, env: { MUSICKY_HOME: home, MUSICKY_ANALYSIS_DIR: analysisDir, MUSICKY_VIRTUALDJ_DIR: virtualDjDir } };
}

async function save(path: string, content: string | Buffer) {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, content);
}

/** The folder with the MP3 files. The name has the hash of the code that makes them, so a change makes new files. */
async function makeMusic(): Promise<string> {
  const hash = createHash('sha256');
  for (const name of CREATORS) hash.update(await readFile(join(import.meta.dirname, name)));
  const folder = join(CACHE, hash.digest('hex').slice(0, 12));
  if (existsSync(folder)) return folder;

  const draft = `${folder}.${process.pid}`;
  const measured: Record<string, Measured> = {};
  const open = [...SONGS];
  async function work() {
    for (let song = open.shift(); song; song = open.shift()) measured[song.file] = await makeSong(song, join(draft, song.file));
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  await save(join(draft, MEASURED), JSON.stringify(measured));
  // Two test runs can come here at the same time. The first one wins, and both results are the same.
  await rename(draft, folder).catch(() => rm(draft, { recursive: true, force: true }));
  return folder;
}

async function makeSong(song: Song, path: string): Promise<Measured> {
  await mkdir(dirname(path), { recursive: true });
  const sound = render(song);
  await encode(song, sound, path);
  const file = await readFile(path);
  const loud = barsOf(song).map((_, i) => loudness(sound, song.firstDownbeat + i * barSeconds(song), barSeconds(song)));
  const top = Math.max(...loud);
  const peaks = Array.from({ length: Math.floor((sound.length / 2 / RATE) * PEAK_RATE) }, (_, i) => loudness(sound, i / PEAK_RATE, 1 / PEAK_RATE));
  return {
    sha256: createHash('sha256').update(file).digest('hex'),
    bytes: file.length,
    loud: loud.map((level) => Number((level / top).toFixed(3))),
    peaks: peaks.map((level) => Number((level / top).toFixed(3))),
  };
}

function loudness(sound: Int16Array, from: number, seconds: number): number {
  const part = sound.subarray(Math.round(from * RATE) * 2, Math.round((from + seconds) * RATE) * 2);
  return Math.sqrt(part.reduce((sum, x) => sum + x * x, 0) / part.length) / 32768;
}

function encode({ tag, bpm, cover }: Song, sound: Int16Array, path: string): Promise<void> {
  const { artist, title, genre, key, energy, hashtags, album, label, year, remixer, isrc } = tag;
  const comment = [energy && key && `${key} - ${energy}`, hashtags].filter(Boolean).join(' ');
  const tags = { artist, title, genre, TKEY: key, TBPM: Math.round(bpm), EnergyLevel: energy, comment, album, publisher: label, date: year, TPE4: remixer, TSRC: isrc };
  const drawing = `color=c=${cover}:s=300x300:r=1:d=1,drawbox=x=60:y=60:w=180:h=180:c=white@0.25:t=12`;
  const picture = cover ? ['-f', 'lavfi', '-i', drawing, '-map', '0:a', '-map', '1:v', '-c:v', 'mjpeg', '-disposition:v', 'attached_pic', '-metadata:s:v', 'comment=Cover (front)'] : [];
  const metadata = Object.entries(tags).flatMap(([name, value]) => (value ? ['-metadata', `${name}=${value}`] : []));
  const input = ['-f', 's16le', '-ar', String(RATE), '-ac', '2', '-i', '-'];
  const ffmpeg = spawn('ffmpeg', ['-v', 'error', '-y', ...input, ...picture, ...metadata, '-c:a', 'libmp3lame', '-b:a', '128k', '-compression_level', '8', '-id3v2_version', '3', path], { stdio: ['pipe', 'ignore', 'inherit'] });
  ffmpeg.stdin.on('error', () => {}); // The exit code tells what went wrong.
  ffmpeg.stdin.end(Buffer.from(sound.buffer));
  return new Promise((done, fail) => {
    ffmpeg.on('error', () => fail(new Error('The test library needs ffmpeg. Install it with "brew install ffmpeg".')));
    ffmpeg.on('close', (code) => (code === 0 ? done() : fail(new Error(`ffmpeg cannot make "${path}".`))));
  });
}
