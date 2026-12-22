import { IconAlertTriangle, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlus } from '@tabler/icons-react';
import { useDeferredValue, useMemo, useState } from 'react';
import { describeFit } from '../../../core/fit';
import { inScope } from '../../../core/session';
import type { Track, TrackId } from '../../../core/types';
import { Cover } from '../../Cover';
import { player, usePlaying } from '../../player';
import { load, useStore } from '../../store';
import { nextTracks, WISHES, type Wish } from './draft';
import './NextTracks.css';

const SHOWN = 12;
const WISH_NAMES: Record<Wish, string> = { calmer: 'Calmer', same: 'Same', more: 'More' };

/** Tracks that fit after `after`. Click a track to hear it, use the plus to put it into the set. */
export function NextTracks({ after, onInsert }: { after: Track; onInsert: (id: TrackId) => void }) {
  const [wish, setWish] = useState<Wish>('same');
  const tracks = useStore((s) => s.tracks);
  const byId = useStore((s) => s.byId);
  const state = useStore((s) => s.session.state);
  const playing = usePlaying();
  // The set reacts at once to each key. This list follows a moment later.
  const from = useDeferredValue(after);
  const found = useMemo(() => {
    const used = state.set.flatMap((s) => byId.get(s.id) ?? []);
    return nextTracks(from, tracks.filter((t) => inScope(t, state)), used, wish, SHOWN);
  }, [from, tracks, byId, state, wish]);

  const hear = (track: Track) => {
    if (playing.playing && playing.id === track.id) return player.stop();
    load(track.id);
    player.play(track);
  };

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
            const now = playing.playing && playing.id === track.id;
            return (
              <li key={i} data-playing={now || undefined} onPointerEnter={() => player.prepare(track)}>
                <button className="quiet next-play" onClick={() => hear(track)} aria-label={`${now ? 'Stop' : 'Play'} ${track.title}, ${track.artist}, ${describeFit(fit)}`} title={`${track.title}\n${track.artist}\n${describeFit(fit)}`}>
                  <span className="next-cover">
                    <Cover id={track.id} size={44} />
                    {now ? <IconPlayerPauseFilled size={20} /> : <IconPlayerPlayFilled size={20} />}
                  </span>
                  <span className="next-name">
                    <strong className="cut">{track.title}</strong>
                    <small className="cut">{track.artist}</small>
                  </span>
                  <span className="next-numbers">
                    <span>{Math.round(track.grid.bpm * 10) / 10} <small>BPM</small></span>
                    <small>{track.key ?? 'no key'}, {track.energy == null ? 'no energy' : `energy ${track.energy}`}</small>
                  </span>
                  <small className="next-reason">
                    {!fit.good && <IconAlertTriangle size={16} stroke={2} aria-hidden />}
                    <span className="cut">{describeFit(fit)}</span>
                  </small>
                </button>
                <button className="icon" onClick={() => onInsert(track.id)} aria-label={`Put ${track.title} after ${after.title}`} title="Put into the set">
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
