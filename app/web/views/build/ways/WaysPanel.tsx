import { IconCheck, IconLink, IconPlus, IconRoute, IconX } from '@tabler/icons-react';
import { memo } from 'react';
import { bpmText } from '../../../../core/bars';
import type { Way } from '../../../../core/graph';
import { keyColour } from '../../../../core/key';
import { reasonsFor } from '../../../../core/reasons';
import type { Track, TrackId } from '../../../../core/types';
import { Cover } from '../../../Cover';
import { player } from '../../../player';
import { useStore } from '../../../store';
import { ReasonBars, weakReasons } from '../Reasons';
import { setEnergy, useWork, type Energy } from '../look';
import { add, hear, route, toggleLink } from '../pairs';
import './WaysPanel.css';

const ENERGY: Record<Energy, string> = { calmer: 'Calmer', same: 'Same', more: 'More' };
const GROUPS: Record<Way['of'], string> = { link: 'Linked', set: 'In the set', library: 'New' };

interface WaysPanelProps {
  after: Track;
  ways: Way[];
  /** The place on the route of each song that is on it, from 1. */
  places: ReadonlyMap<TrackId, number>;
  onClose?: () => void;
}

/** The songs that can come after this one. The person hears the change with a key or a click, and links it when it is good. */
export function WaysPanel({ after, ways, places, onClose }: WaysPanelProps) {
  const energy = useWork((w) => w.energy);
  const heard = useStore((s) => (s.change?.from === after.id ? s.change.to : null));
  const place = places.get(after.id);
  return (
    <aside className="ways" aria-labelledby="ways-title">
      <div className="ways-head">
        <h3 id="ways-title">After this song</h3>
        {onClose && <button className="quiet icon" onClick={onClose} aria-label="Close the ways out" title="Close (Esc)"><IconX size={18} stroke={1.75} /></button>}
        <small className="cut" title={after.title}>{after.title}, <span style={{ color: keyColour(after.key) }}>{after.key ?? 'no key'}</span>, {bpmText(after)}</small>
        <div className="segments" role="group" aria-label="Energy of the next song">
          {(Object.keys(ENERGY) as Energy[]).map((e) => <button key={e} aria-pressed={energy === e} onClick={() => setEnergy(e)}>{ENERGY[e]}</button>)}
        </div>
      </div>
      {ways.length ? (
        <ul className="ways-list scroll">
          {ways.map((way, i) => {
            const isFirst = way.of !== ways[i - 1]?.of;
            return [
              isFirst && (
                <li key={way.of} className="ways-group" aria-hidden>
                  <small>{GROUPS[way.of]}</small>
                  {i === 0 && <small>key, tempo, sound, energy, voices</small>}
                </li>
              ),
              // The song is the key, so a row that moves keeps its cover.
              <WayRow key={way.track.id} after={after} way={way} number={i + 1} isHeard={heard === way.track.id} place={places.get(way.track.id)} isNext={place != null && places.get(way.track.id) === place + 1} />,
            ];
          })}
        </ul>
      ) : (
        <p className="dim ways-none">{energy === 'same' ? 'No song in your folders fits after this one.' : `No ${energy === 'more' ? 'song with more energy' : 'calmer song'} fits here. Try “Same”.`}</p>
      )}
    </aside>
  );
}

interface WayRowProps {
  after: Track;
  way: Way;
  number: number;
  isHeard: boolean;
  place: number | undefined;
  isNext: boolean;
}

const WayRow = memo(function WayRow({ after, way: { track, link, of, fit }, number, isHeard, place, isNext }: WayRowProps) {
  const reasons = reasonsFor(after, track, link ?? undefined);
  const weak = weakReasons(reasons);
  const pair = { from: after.id, to: track.id };
  const size = Math.abs(fit.tempo);
  return (
    <li className="way" data-heard={isHeard || undefined} onPointerEnter={() => player.prepare(after, track, link)}>
      <button className="quiet way-hear" onClick={() => hear(pair, after.id)} aria-label={`Hear ${track.title} by ${track.artist || 'an unknown artist'} after ${after.title}. ${reasons.map((r) => r.text).join(', ')}`} title={`${track.title}\n${track.artist}`} aria-keyshortcuts={number < 10 ? String(number) : undefined}>
        <kbd>{number < 10 ? number : ''}</kbd>
        <Cover id={track.id} size={44} />
        <span className="way-name">
          <strong className="cut">{track.title}</strong>
          <small className="cut">{weak && <em>{weak}</em>}{weak && track.artist && ', '}{track.artist}</small>
        </span>
        <span className="way-fit">
          <small><b style={{ color: keyColour(track.key) }}>{track.key ?? '?'}</b> {size < 0.05 ? bpmText(track) : `${fit.tempo > 0 ? '+' : '−'}${size.toFixed(1)}%`}</small>
          <ReasonBars reasons={reasons} />
        </span>
      </button>
      {of === 'library' ? (
        <button className="quiet icon" onClick={() => add(after.id, track.id)} aria-label={`Put ${track.title} after ${after.title}`} title="Put into the set"><IconPlus size={18} stroke={1.75} /></button>
      ) : of === 'set' ? (
        <button className="quiet icon" onClick={() => toggleLink(pair)} aria-label={`Link ${after.title} into ${track.title}`} title={place ? `Link it. It is number ${place} of the route.` : 'Link it'}><IconLink size={18} stroke={1.75} /></button>
      ) : isNext ? (
        <span className="way-next" title="The route goes there"><IconCheck size={18} stroke={1.75} aria-label="The route goes there" /></span>
      ) : (
        <button className="quiet icon" onClick={() => route(pair)} aria-label={`The route goes from ${after.title} into ${track.title}`} title="The route goes there"><IconRoute size={18} stroke={1.75} /></button>
      )}
    </li>
  );
});
