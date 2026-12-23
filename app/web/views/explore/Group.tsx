import { IconX } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { suggestGroup } from '../../../core/similar';
import type { Track, TrackId } from '../../../core/types';
import { attempt } from '../../notice';
import { Unmeasured } from './Near';
import { loadSounds } from './sounds';

/* "Suggest a group": songs without a tag that sound alike. They are only chosen, nothing is saved. */

type Offer = { is: 'group' } | { is: 'none' } | { is: 'unmeasured' };

/** `onGroup` chooses the songs of the group. The songs that were shown do not come again while the view is open. */
export function useGroup(found: Track[], chosen: number, onGroup: (ids: TrackId[]) => void) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const seen = useRef(new Set<TrackId>());

  const suggest = () =>
    void attempt(async () => {
      const sounds = await loadSounds();
      const waiting = found.filter((t) => !t.tags.length);
      if (waiting.length && !waiting.some((t) => sounds[t.id])) return setOffer({ is: 'unmeasured' });
      const ids = suggestGroup(waiting, sounds, seen.current).map((t) => t.id);
      ids.forEach((id) => seen.current.add(id));
      setOffer({ is: ids.length ? 'group' : 'none' });
      if (ids.length) onGroup(ids);
    });

  // The line about a group goes away with the choice.
  const shown = offer && (offer.is !== 'group' || chosen > 0) ? offer : null;
  const line = shown && (
    <div className="group-line">
      {shown.is === 'unmeasured' ? (
        <Unmeasured text="Musicky did not measure the sound of these songs yet." />
      ) : (
        <p role="status">{shown.is === 'group' ? `These ${chosen} songs sound alike. Take out what does not fit, then give them a word.` : 'No group of songs that sound alike and have no tag is left.'}</p>
      )}
      {shown.is === 'group' && <button className="quiet" onClick={suggest}>Other songs</button>}
      <button className="quiet icon" aria-label="Close the suggestion" title="Close" onClick={() => setOffer(null)}><IconX size={18} stroke={1.75} /></button>
    </div>
  );
  return { suggest, line };
}
