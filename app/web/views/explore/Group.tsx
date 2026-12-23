import { IconX } from '@tabler/icons-react';
import { useRef, useState } from 'react';
import { suggestGroup } from '../../../core/similar';
import type { Track, TrackId } from '../../../core/types';
import { attempt } from '../../notice';
import { Unmeasured } from './Near';
import { loadSounds } from './sounds';
import { m } from '../../words';

/* "Suggest a group": songs without a tag that sound alike. They are only chosen, nothing is saved. */

type Offer = { is: 'group'; ids: ReadonlySet<TrackId> } | { is: 'none' } | { is: 'unmeasured' };

/** `onGroup` chooses the songs of the group. The songs that were shown do not come again while the view is open. */
export function useGroup(found: Track[], chosen: Track[], onGroup: (ids: TrackId[]) => void) {
  const [offer, setOffer] = useState<Offer | null>(null);
  const seen = useRef(new Set<TrackId>());

  const suggest = () =>
    void attempt(async () => {
      const sounds = await loadSounds();
      const waiting = found.filter((t) => !t.tags.length);
      if (waiting.length && !waiting.some((t) => sounds[t.id])) return setOffer({ is: 'unmeasured' });
      const ids = suggestGroup(waiting, sounds, seen.current).map((t) => t.id);
      ids.forEach((id) => seen.current.add(id));
      setOffer(ids.length ? { is: 'group', ids: new Set(ids) } : { is: 'none' });
      if (ids.length) onGroup(ids);
    });

  // The line is about the songs of the group. It goes away with them, and with a different choice.
  const shown = offer && (offer.is !== 'group' || (chosen.length > 0 && chosen.every((t) => offer.ids.has(t.id)))) ? offer : null;
  const line = shown && (
    <div className="group-line">
      {shown.is === 'unmeasured' ? (
        <Unmeasured text={m.explore_group_unmeasured()} />
      ) : (
        <p role="status">{shown.is === 'group' ? m.explore_group_found({ count: chosen.length }) : m.explore_group_none()}</p>
      )}
      {shown.is === 'group' && <button className="quiet" onClick={suggest}>{m.explore_group_other()}</button>}
      <button className="quiet icon" aria-label={m.explore_group_close()} title={m.app_close()} onClick={() => setOffer(null)}><IconX size={18} stroke={1.75} /></button>
    </div>
  );
  return { suggest, line };
}
