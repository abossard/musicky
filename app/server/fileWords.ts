import type { PersonNews, TrackId } from '../core/types';
import type { Database } from './database';
import { createPersonStore } from './personStore';

/** What Musicky knows about the hashtags in the files: which ones are its own, and which ones are new. */
export interface FileWords {
  /** Musicky writes these hashtags: the phase of the song, and its tags. A phase that is also a tag stays a tag. */
  write(track: TrackId, phase: string, tags: string[]): void;
  /** The phase that Musicky wrote among the hashtags of a file. */
  phaseIn(track: TrackId, hashtags: string[]): string | undefined;
  /** The tags among the hashtags of a file. A phase that Musicky wrote is not a tag. */
  tagsIn(track: TrackId, hashtags: string[]): string[];
  /** The words on the pad and in the lists of the person. Their spelling counts before the one in the files. */
  ofPerson(): string[];
  /**
   * The tags that the files have now. A word that was never in a file before comes from a different program, so it joins the list of the person.
   * A word that was there before does not come back, because the person removed it. Null when no list changes.
   */
  learn(files: { track: TrackId; tags: string[]; before: string[] }[]): PersonNews | null;
}

export function createFileWords(db: Database): FileWords {
  const layer = createPersonStore(db);
  const addPhase = db.prepare('INSERT OR IGNORE INTO own_phases (track, word) VALUES (?, ?)');
  const dropPhase = db.prepare('DELETE FROM own_phases WHERE track = ? AND word = ?');
  const phasesOf = db.prepare<[TrackId], string>('SELECT word FROM own_phases WHERE track = ?').pluck();
  const addWord = db.prepare('INSERT OR IGNORE INTO file_words (track, word) VALUES (?, ?)');
  const isNew = (track: TrackId, word: string) => addWord.run(track, word.toLowerCase()).changes > 0;

  return {
    write: db.transaction((track: TrackId, phase: string, tags: string[]) => {
      if (phase && !tags.includes(phase)) addPhase.run(track, phase);
      tags.forEach((word) => {
        dropPhase.run(track, word);
        isNew(track, word); // Its own words are no news at the next import, also when the person removed them in the meantime.
      });
    }),
    phaseIn(track, hashtags) {
      const phases = phasesOf.all(track);
      return hashtags.find((word) => phases.includes(word));
    },
    tagsIn(track, hashtags) {
      const phases = phasesOf.all(track);
      return hashtags.filter((word) => !phases.includes(word));
    },
    ofPerson() {
      const { pad, tags } = layer.read().person;
      return [...Object.values(pad).flatMap(({ words }) => words.filter((word) => word !== null)), ...Object.values(tags).flat()];
    },
    learn: db.transaction((files: { track: TrackId; tags: string[]; before: string[] }[]) => {
      const lists = layer.read().person.tags;
      const tags: Record<TrackId, string[]> = {};
      for (const { track, tags: now, before } of files) {
        before.forEach((word) => isNew(track, word));
        const fresh = now.filter((word) => isNew(track, word));
        const list = lists[track];
        const known = new Set(list?.map((word) => word.toLowerCase()));
        const added = fresh.filter((word) => !known.has(word.toLowerCase()));
        if (list && added.length) tags[track] = [...list, ...added];
      }
      return Object.keys(tags).length ? layer.write({ tags }) : null;
    }),
  };
}
