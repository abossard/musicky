import { createHash } from 'node:crypto';
import { readFile, readdir, realpath, stat } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Grid, TrackId } from '../core/types';
import { OLD_FILE } from './analysis';
import { audioHash } from './audioHash';
import { nameFolders, type Surroundings } from './composeLibrary';
import type { Config } from './config';
import { isOnlyInCloud } from './files';
import { gridOfAnalysis } from './grids';
import { readMp3Info } from './mp3';
import { importTrack, type FinalFile, type RawFile, type StoredDetail, type TrackRow } from './trackImport';
import { readCollection, type VirtualDjSong } from './virtualdj';
import { kicksAfterBeats, stemsOfBars, waveFile } from './waves';
import { barsToEnd, completeLevels, loudnessOfBars, type Levels } from './wholeTrack';

/** One track as it is on the disk now. */
export interface TrackFile {
  id: TrackId;
  path: string;
  /** With links resolved, as VirtualDJ knows it. */
  realPath: string;
  missing: boolean;
  /** Only the name and the size are on this computer. Musicky does not read the file, because that starts a download. */
  inCloud: boolean;
  /** Changes with the curves of the stems. Missing when there are none. */
  wave?: string;
  /** State of the analysis files and the MP3 file. A file that is gone keeps its last state. */
  stamp: string;
}

/** The files that the library comes from. This module only reads. */
export interface LibrarySources {
  /** Changes when the index, the map, the answers, the list of old analyses or the VirtualDJ collection change. */
  state(): Promise<string>;
  /** The tracks of the index, one for each file. Without a readable index, the `known` tracks stay. */
  files(known: Map<TrackId, { path: string; stamp: string }>): Promise<TrackFile[]>;
  /** Null when the analysis is not complete or is damaged. */
  load(file: TrackFile): Promise<{ row: TrackRow; detail: StoredDetail } | null>;
  surroundings(files: TrackFile[], folderNames: Record<string, string>): Promise<Surroundings>;
}

/** Change this number when the import makes different rows from the same files. */
const IMPORT_RULES = '11';

/** Python writes NaN for a bar without a value. That is not JSON. The same word in a text, such as a title, stays. */
const PYTHON_NUMBERS = /"(?:[^"\\]|\\.)*"|(?<=[[:,]\s*)(?:NaN|-?Infinity)(?=\s*[,\]}])/g;

async function parseFile<T>(path: string): Promise<T> {
  const text = await readFile(path, 'utf8');
  return JSON.parse(text.includes('NaN') || text.includes('Infinity') ? text.replace(PYTHON_NUMBERS, (found) => (found[0] === '"' ? found : 'null')) : text) as T;
}

/** Changes when one of the files changes. Null when a file is gone. */
async function stampOf(...paths: string[]): Promise<string | null> {
  const states = await Promise.all(paths.map((path) => stat(path).catch(() => null)));
  return states.includes(null) ? null : states.map((s) => `${s!.mtimeMs}:${s!.size}`).join('|');
}

/** QLC+ can add a file again with a new id after an export. The id that the sessions know stays. */
function oneForEachFile(index: Record<TrackId, { path: string }>, known: ReadonlyMap<TrackId, unknown>): [TrackId, string][] {
  const ids = new Map<string, TrackId>();
  for (const [id, { path }] of Object.entries(index)) if (!ids.has(path) || (known.has(id) && !known.has(ids.get(path)!))) ids.set(path, id);
  return [...ids].map(([path, id]) => [id, path]);
}

function countEach<T>(values: T[]): Map<T, number> {
  const counts = new Map<T, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
}

export function createLibrarySources(config: Config, readers = { readMp3Info, readCollection }): LibrarySources {
  const inAnalysis = (...parts: string[]) => join(config.analysisDir, ...parts);
  const indexFile = inAnalysis('index.json');
  const mapFile = inAnalysis('map.json');
  const answersFile = inAnalysis('rounds', 'answers.json');
  const oldFile = inAnalysis(OLD_FILE);
  const collectionFile = join(config.virtualDjDir, 'database.xml');
  const rawFile = (id: TrackId) => inAnalysis(`${id}.json`);
  const finalFile = (id: TrackId) => inAnalysis('final', `${id}.json`);
  const waves = (id: TrackId) => waveFile(config.analysisDir, id);

  /** The sound needs the whole file, and the files of a library have many gigabytes. So only four are in memory at a time. */
  const reading: Promise<unknown>[] = Array(4).fill(Promise.resolve());
  let turn = 0;
  function soundOf(path: string): Promise<string | undefined> {
    const at = turn++ % reading.length;
    const sound = reading[at].then(() => readFile(path)).then((bytes) => audioHash(bytes).slice(0, 16), () => undefined);
    reading[at] = sound;
    return sound;
  }

  /** Reading the collection takes time, so it stays in memory until the file changes. While VirtualDJ writes the file, the last good songs stay. */
  let collection = { stamp: null as string | null, songs: new Map<string, VirtualDjSong>() };
  async function songsByPath() {
    const stamp = await stampOf(collectionFile);
    if (stamp !== collection.stamp) {
      try {
        collection = { stamp, songs: readers.readCollection(config.virtualDjDir) };
      } catch (error) {
        console.warn((error as Error).message);
      }
    }
    return collection.songs;
  }

  /** The levels of all bars of the track. The curves of the stems are a large file, so Musicky reads them only when levels are missing. */
  async function levelsOf({ bars: { levels }, peaks }: RawFile, grid: Grid, curves: string): Promise<Levels> {
    const known = levels.loud ?? [];
    const bars = Math.max(known.length, barsToEnd(grid, peaks));
    if (bars === known.length && known.some((level) => level != null)) return levels;
    return completeLevels(levels, bars, { ...(await stemsOfBars(curves, grid, bars)), loud: loudnessOfBars(peaks, grid, bars) });
  }

  async function candidates(): Promise<Surroundings['candidates']> {
    const names = await readdir(inAnalysis('candidates')).catch(() => []);
    const files = await Promise.all(names.map((name) => readdir(inAnalysis('candidates', name)).catch(() => [])));
    return new Map(names.map((name, i) => [name, new Set(files[i].map((file) => basename(file, '.json')))] as const).filter(([, ids]) => ids.size));
  }

  return {
    state: async () => String(await Promise.all([indexFile, mapFile, answersFile, oldFile, collectionFile].map((file) => stampOf(file)))),

    async files(known) {
      const index = await parseFile<Record<TrackId, { path: string }>>(indexFile).catch(() => Object.fromEntries(known));
      return Promise.all(
        oneForEachFile(index, known).map(async ([id, path]) => {
          const last = known.get(id)?.stamp;
          const [, oldAnalysis = '', oldMp3 = ''] = last?.split(' ') ?? [];
          const results = await stampOf(rawFile(id), finalFile(id));
          const curves = await stampOf(waves(id));
          const analysis = results && `${results}|${curves}`;
          const mp3 = await stampOf(path);
          const inCloud = await stat(path).then(isOnlyInCloud, () => false);
          const fresh = [IMPORT_RULES, analysis ?? oldAnalysis, mp3 ?? oldMp3].join(' ');
          const isAway = mp3 == null;
          // An import without the MP3 file gets its own stamp, so Musicky reads the tag when the file is there again. Without a new analysis, the last import stays.
          // It also stays for a file in the cloud that did not change, when only the import rules are new.
          const isKept = last && (analysis ?? oldAnalysis) === oldAnalysis && (isAway || (inCloud && mp3 === oldMp3));
          const stamp = isKept ? last : (inCloud || isAway) && fresh !== last ? `${fresh} without-file` : fresh;
          return {
            id,
            path,
            realPath: await realpath(path).catch(() => path),
            missing: isAway,
            wave: curves ? createHash('sha1').update(curves).digest('hex').slice(0, 8) : undefined,
            inCloud,
            stamp,
          };
        }),
      );
    },

    async load({ id, path, missing, inCloud }) {
      const file = basename(path);
      try {
        const [raw, final] = await Promise.all([parseFile<RawFile>(rawFile(id)), parseFile<FinalFile>(finalFile(id))]);
        const isAway = missing || inCloud;
        const tag = isAway ? null : await readers.readMp3Info(path).catch(() => null);
        const sound = isAway ? undefined : await soundOf(path);
        const grid = gridOfAnalysis(final.grid, await kicksAfterBeats(waves(id)));
        const { row, detail } = importTrack(id, file, raw, final, grid, await levelsOf(raw, grid, waves(id)), tag);
        // A new edit of a track can have its hidden tag. What is in this tag belongs to the other track.
        const isOfOtherSound = detail.hiddenTag?.sound != null && detail.hiddenTag.sound !== sound;
        return { row: { ...row, sound }, detail: isOfOtherSound ? { ...detail, hiddenTag: null } : detail };
      } catch (error) {
        console.warn(`The analysis of "${file}" cannot be read. ${(error as Error).message}`);
        return null;
      }
    },

    async surroundings(files, folderNames) {
      const songs = await songsByPath();
      const answers = await parseFile<Record<string, { track: TrackId }>>(answersFile).catch(() => ({}));
      return {
        folders: nameFolders(files.map((f) => dirname(f.path)), folderNames),
        map: await parseFile<Surroundings['map']>(mapFile).catch(() => ({ tracks: {} })),
        answers: countEach(Object.values(answers).map((a) => a.track)),
        candidates: await candidates(),
        old: new Set(await parseFile<TrackId[]>(oldFile).catch(() => [])),
        secondsForTrack: await parseFile<{ seconds: number }>(inAnalysis('speed.json')).then(({ seconds }) => seconds, () => null),
        songs: new Map(files.flatMap((f) => { const song = songs.get(f.realPath); return song ? [[f.id, song]] : []; })),
      };
    },
  };
}
