import type { HiddenTag, PersonNews, PersonPatch, TrackId } from '../core/types';
import { linkId } from '../core/graph';
import { isAction } from './actions';
import type { Database } from './database';
import { decisionsIn } from './hiddenTag';
import { createPersonStore } from './personStore';

/**
 * The hidden tags of a different library, for example from a different computer: the edits in them become a part of the layer of the person, and the links become offers.
 * What the person has here always wins. Musicky takes each tag one time, so an original that the person brought back stays.
 */
export interface ForeignTags {
  /** Null when there is nothing new. */
  learn(tags: { track: TrackId; tag: HiddenTag }[]): PersonNews | null;
  /** A tag that this library writes. Its content is not new. */
  remember(track: TrackId, written: string): void;
}

export function createForeignTags(db: Database): ForeignTags {
  const layer = createPersonStore(db);
  const add = db.prepare('INSERT OR IGNORE INTO known_tags (track, written) VALUES (?, ?)');
  const isNew = (track: TrackId, written: string) => add.run(track, written).changes > 0;

  return {
    learn: db.transaction((tags) => {
      const { edits, links, offers } = layer.read().person;
      const patch: Required<Pick<PersonPatch, 'edits' | 'offers'>> = { edits: {}, offers: {} };
      for (const { track, tag } of tags) {
        const found = decisionsIn(tag, track);
        if ((!found.edit && !found.links.length) || !isNew(track, tag.written)) continue;
        // The tag comes from a file, so its content can be anything.
        if (found.edit && !edits[track] && isAction({ type: 'edit', edits: { [track]: found.edit } })) patch.edits[track] = found.edit;
        for (const link of found.links) {
          const id = linkId(link.from, link.to);
          if (!links[id] && !offers[id] && isAction({ type: 'link', link })) patch.offers[id] = link;
        }
      }
      return layer.write(patch);
    }),
    remember: (track, written) => void add.run(track, written),
  };
}
