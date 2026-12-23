import { describe, expect, it } from 'vitest';
import { linkId, newLink } from '../../../core/graph';
import type { Track } from '../../../core/types';
import { offersToShow } from './offers';

describe('offersToShow', () => {
  const byId = new Map(['a', 'b'].map((id) => [id, { id } as Track]));

  it.each([
    ['both songs are in the library', 'a', 'b', 1],
    ['the first song is not', 'x', 'b', 0],
    ['the second song is not', 'a', 'x', 0],
  ])('%s', (_, from, to, shown) => {
    expect(offersToShow({ [linkId(from, to)]: newLink(from, to) }, byId)).toHaveLength(shown);
  });
});
