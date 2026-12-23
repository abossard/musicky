import { useMemo } from 'react';
import { padOf } from '../core/tags';
import type { PadRow, TrackId } from '../core/types';
import { act, getState, useStore } from './store';

/** Give the tag to all the tracks, or take it away when all of them have it. */
export function toggleTag(ids: TrackId[], tag: string) {
  const { byId } = getState();
  const before = Object.fromEntries(ids.map((id) => [id, byId.get(id)?.tags ?? []]));
  act({ type: 'tag', ids, tag, on: !ids.every((id) => before[id].includes(tag)), before });
}

/** The three rows of the pad. The same rows are the same object. */
export function usePad(): PadRow[] {
  const pad = useStore((s) => s.person.pad);
  return useMemo(() => padOf({ pad }), [pad]);
}
