import { IconAlertTriangle, IconHeadphones, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerStop, IconPlus } from '@tabler/icons-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { describeFit } from '../../../core/fit';
import { inScope } from '../../../core/session';
import type { Track, TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { player } from '../../player';
import { useStore } from '../../store';
import { nextTracks, WISHES, type Wish } from './draft';
import './NextTracks.css';
import { Numbers } from './Numbers';
import type { SetEditor } from './useSetEditor';

const SHOWN = 12;
const WISH_NAMES: Record<Wish, string> = { calmer: 'Calmer', same: 'Same', more: 'More' };

interface NextTracksProps {
  after: Track;
  sound: SetEditor['sound'];
  onInsert: (id: TrackId) => void;
}

/** Tracks that fit after `after`. Click a track to hear it, use the headphones to hear the change, and the plus to put it into the set. */
export function NextTracks({ after, sound, onInsert }: NextTracksProps) {
  const [wish, setWish] = useState<Wish>('same');
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const state = useStore((s) => s.session.state);
  // The set reacts at once to each key. This list follows a moment later.
  const from = useDeferredValue(after);
  const found = useMemo(() => {
    const used = state.set.flatMap((s) => byId.get(s.id) ?? []);
    return nextTracks(from, tracks.filter((t) => inScope(t, state)), used, wish, SHOWN);
  }, [from, tracks, byId, state, wish]);

  return (
    <aside className="next" aria-labelledby="next-title">
      <div className="next-head">
        <h3 id="next-title">Good next tracks</h3>
        <small className="cut" title={after.title}>After “{after.title}”</small>
        <div className="row">
          <small id="wish">Energy</small>
          <div className="segments" role="group" aria-labelledby="wish">
            {WISHES.map((w) => (
              <button key={w} aria-pressed={wish === w} onClick={() => setWish(w)}>{WISH_NAMES[w]}</button>
            ))}
          </div>
        </div>
      </div>
      {found.length ? (
        <ul className="next-list scroll">
          {/* The place is the key: after a click on the plus, the focus stays on the same button. */}
          {found.map(({ track, fit }, i) => {
            const now = sound.played === track.id;
            const heard = sound.heard === track.id;
            return (
              <li key={i} data-playing={now || undefined} onPointerEnter={() => player.prepare(track)}>
                <button className="quiet next-play" onClick={() => sound.playOrStop(track.id)} aria-label={`${now ? 'Stop' : 'Play'} ${track.title}, ${track.artist}, ${describeFit(fit)}`} title={`${track.title}\n${track.artist}\n${describeFit(fit)}`}>
                  <span className="next-cover">
                    <Cover id={track.id} size={44} />
                    {now ? <IconPlayerPauseFilled size={20} /> : <IconPlayerPlayFilled size={20} />}
                  </span>
                  <span className="next-name">
                    <strong className="cut">{track.title}</strong>
                    <small className="cut">{track.artist}</small>
                  </span>
                  <span className="next-numbers">
                    <Numbers track={track} />
                  </span>
                  <small className="next-reason">
                    {!fit.good && <IconAlertTriangle size={16} stroke={2} aria-hidden />}
                    <span className="cut">{describeFit(fit)}</span>
                  </small>
                </button>
                <button className="quiet icon" onClick={() => sound.hear(track.id, after.id)} aria-label={`${heard ? 'Stop' : 'Hear'} the change from ${after.title} to ${track.title}`} title="Hear the change">
                  {heard ? <IconPlayerStop size={18} stroke={1.75} /> : <IconHeadphones size={18} stroke={1.75} />}
                </button>
                <button className="quiet icon" onClick={() => onInsert(track.id)} aria-label={`Put ${track.title} after ${after.title}`} title="Put into the set">
                  <IconPlus size={18} stroke={1.75} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="dim">{wish === 'same' ? 'There are no more tracks in your folders.' : `No ${wish === 'more' ? 'track with more energy' : 'calmer track'} is left. Try “Same”.`}</p>
      )}
    </aside>
  );
}
