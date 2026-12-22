import type { TrackId } from '../core/types';
import { act, getState } from './store';

/** Give the tag to all the tracks, or take it away when all of them have it. */
export function toggleTag(ids: TrackId[], tag: string) {
  const { byId } = getState();
  const before = Object.fromEntries(ids.map((id) => [id, byId.get(id)?.tags ?? []]));
  act({ type: 'tag', ids, tag, on: !ids.every((id) => before[id].includes(tag)), before });
}
