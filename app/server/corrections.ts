import { mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, watch, writeFileSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { ANALYSIS, OWN, putOver, tidy, VIRTUALDJ_GRID, type Part, type TrackEdit } from '../core/edits';
import type { Person, Track, TrackId } from '../core/types';
import { isAction } from './actions';
import { audioHash } from './audioHash';
import { isOnlyInCloud } from './files';

/**
 * The corrections of beat grids and sections that Musicky shares with other programs, such as Bossylights: one folder for each song, one file
 * for each program. Each program writes only its own file. The form is in docs/song-data.md.
 * The database stays the source for the corrections of Musicky, because undo works there. The file is a copy for the others.
 */
export interface Corrections {
  /** The tracks with what the person corrected in other programs. */
  addTo(tracks: Track[]): Track[];
  /** Writes the corrections of Musicky that changed since the last time. */
  save(edits: Person['edits']): Promise<void>;
  close(): void;
}

const SCHEMA = 'song-corrections/1';
const PROGRAM = /^([a-z0-9-]+)\.json$/;
/** Some programs write a file in many steps. After this rest, in milliseconds, Musicky reads it. */
const REST = 100;

interface CorrectionFile {
  schema: string;
  grid?: { bpm: number; period: number; first_downbeat: number };
  sections?: Part[];
}

/** The content comes from a different program, so it can be anything. Null: Musicky does not know this form. */
function editFrom(text: string): TrackEdit | null {
  const { schema, grid, sections } = JSON.parse(text) as CorrectionFile;
  if (schema !== SCHEMA) return null;
  const edit = tidy({ ...(grid && { grid: { source: 'person', bpm: grid.bpm, period: grid.period, firstDownbeat: grid.first_downbeat } }), sections });
  if (!edit || !isAction({ type: 'edit', edits: { song: edit } })) return null;
  return tidy({ ...edit, sections: putOver([], edit.sections?.map(({ start, end, label }) => ({ start, end, label }))) });
}

const contentOf = ({ grid, sections }: TrackEdit) => ({
  ...(grid && { grid: { bpm: grid.bpm, period: grid.period, first_downbeat: grid.firstDownbeat } }),
  ...(sections && { sections }),
});

/** `songOf` gives the file of a track. `onNews`: a different program changed its corrections. */
export function createCorrections(home: string, songOf: (id: TrackId) => { path: string; seconds: number } | null, onNews: () => void): Corrections {
  const folder = join(home, 'corrections');
  mkdirSync(folder, { recursive: true });
  const isOther = (name: string) => ![OWN, ANALYSIS, VIRTUALDJ_GRID].includes(name);

  function readOthers(): Map<TrackId, Record<string, TrackEdit>> {
    const found = new Map<TrackId, Record<string, TrackEdit>>();
    for (const id of readdirSync(folder)) {
      let files: string[] = [];
      try {
        files = readdirSync(join(folder, id));
      } catch {
        continue; // Not a folder, or it is gone now.
      }
      for (const file of files.sort()) {
        const program = PROGRAM.exec(file)?.[1];
        if (!program || !isOther(program)) continue;
        try {
          const edit = editFrom(readFileSync(join(folder, id, file), 'utf8'));
          if (edit) found.set(id, { ...found.get(id), [program]: edit });
          else console.warn(`Musicky does not know the form of the corrections in "${id}/${file}".`);
        } catch (error) {
          console.warn(`The corrections in "${id}/${file}" cannot be read. ${(error as Error).message}`);
        }
      }
    }
    return found;
  }

  let others = readOthers();
  let rest: NodeJS.Timeout | undefined;
  const watcher = watch(folder, { recursive: true }, () => {
    clearTimeout(rest);
    rest = setTimeout(() => {
      const next = readOthers();
      if (JSON.stringify([...next]) === JSON.stringify([...others])) return;
      others = next;
      onNews();
    }, REST);
  });

  /** The number of the sound finds the song again after its file moved. A file that is only in the cloud has none, because reading starts a download. */
  async function songFields(id: TrackId) {
    const song = songOf(id);
    if (!song) return { id };
    const state = await stat(song.path).catch(() => null);
    const audio = state && !isOnlyInCloud(state) ? audioHash(await readFile(song.path)) : undefined;
    return { id, audio, ...song };
  }

  const ownFile = (id: TrackId) => join(folder, id, `${OWN}.json`);
  const isWritten = (id: TrackId, edit: TrackEdit) => {
    try {
      const { grid, sections } = JSON.parse(readFileSync(ownFile(id), 'utf8')) as CorrectionFile;
      return JSON.stringify({ grid, sections }) === JSON.stringify({ grid: undefined, sections: undefined, ...contentOf(edit) });
    } catch {
      return false;
    }
  };

  async function write(id: TrackId, edit: TrackEdit) {
    const text = JSON.stringify({ schema: SCHEMA, program: OWN, saved: new Date().toISOString(), song: await songFields(id), ...contentOf(edit) }, null, 1);
    mkdirSync(join(folder, id), { recursive: true });
    const fresh = join(folder, id, `.${OWN}.tmp`);
    writeFileSync(fresh, text, { flush: true });
    renameSync(fresh, ownFile(id));
  }

  function remove(id: TrackId) {
    rmSync(ownFile(id), { force: true });
    try {
      rmdirSync(join(folder, id));
    } catch {
      // A different program has its corrections there, or there is no folder.
    }
  }

  /** What the files have. Null: Musicky just started. Then it writes what is missing and removes nothing, so an empty database takes no work away. */
  let saved: Person['edits'] | null = null;
  let work = Promise.resolve();

  return {
    addTo: (tracks) => (others.size ? tracks.map((track) => (others.has(track.id) ? { ...track, others: others.get(track.id) } : track)) : tracks),
    save(edits) {
      work = work.then(async () => {
        const last = saved;
        saved = edits;
        for (const id of Object.keys(last ?? {})) if (!edits[id]) remove(id);
        for (const [id, edit] of Object.entries(edits)) if (last ? last[id] !== edit : !isWritten(id, edit)) await write(id, edit);
      }).catch((error) => {
        saved = null; // The next time, Musicky looks at all files again.
        console.error('The corrections for other programs cannot be written.', error);
      });
      return work;
    },
    close() {
      clearTimeout(rest);
      watcher.close();
    },
  };
}
