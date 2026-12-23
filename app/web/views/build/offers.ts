import type { Link, LinkId } from '../../../core/graph';
import type { Track, TrackId } from '../../../core/types';

/** A link from a file that waits for an answer. */
export interface Offer {
  id: LinkId;
  link: Link;
  from: Track;
  to: Track;
}

/** The offers that show: both songs are in the library. */
export const offersToShow = (offers: Readonly<Record<LinkId, Link>>, byId: ReadonlyMap<TrackId, Track>): Offer[] =>
  Object.entries(offers).flatMap(([id, link]) => {
    const [from, to] = [byId.get(link.from), byId.get(link.to)];
    return from && to ? [{ id, link, from, to }] : [];
  });
