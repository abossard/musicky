import { IconCheck, IconLink, IconPlus, IconRoute, IconX } from '@tabler/icons-react';
import { memo } from 'react';
import type { Way } from '../../../../core/graph';
import { keyColour } from '../../../../core/key';
import { reasonsFor } from '../../../../core/reasons';
import type { Track, TrackId } from '../../../../core/types';
import { Cover } from '../../../Cover';
import { player } from '../../../player';
import { useStore } from '../../../store';
import { ReasonBars, reasonList, weakReasons } from '../Reasons';
import { setEnergy, useWork, type Energy } from '../look';
import { add, hear, route, toggleLink } from '../pairs';
import './WaysPanel.css';
import { bpmText, m, numberText } from '../../../words';

const ENERGY: Record<Energy, () => string> = { calmer: m.build_calmer, same: m.build_same, more: m.build_more };
const GROUPS: Record<Way['of'], () => string> = { link: m.build_group_linked, set: m.deck_in_set, crate: m.build_group_crate, library: m.export_outside };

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
        <h3 id="ways-title">{m.build_next_tracks()}</h3>
        {onClose && <button className="quiet icon" onClick={onClose} aria-label={m.build_close_next_tracks()} title={m.deck_close_key()}><IconX size={18} stroke={1.75} /></button>}
        <small className="cut" title={after.title}>{after.title}, <span style={{ color: keyColour(after.key) }}>{after.key ?? m.build_no_key()}</span>, {bpmText(after)}</small>
        <div className="segments" role="group" aria-label={m.build_next_energy()}>
          {(Object.keys(ENERGY) as Energy[]).map((e) => <button key={e} aria-pressed={energy === e} onClick={() => setEnergy(e)}>{ENERGY[e]()}</button>)}
        </div>
      </div>
      {ways.length ? (
        <ul className="ways-list scroll">
          {ways.map((way, i) => {
            const isFirst = way.of !== ways[i - 1]?.of;
            return [
              isFirst && (
                <li key={way.of} className="ways-group" aria-hidden>
                  <small>{GROUPS[way.of]()}</small>
                  {i === 0 && <small>{m.build_reason_names()}</small>}
                </li>
              ),
              // The song is the key, so a row that moves keeps its cover.
              <WayRow key={way.track.id} after={after} way={way} number={i + 1} isHeard={heard === way.track.id} place={places.get(way.track.id)} isNext={place != null && places.get(way.track.id) === place + 1} />,
            ];
          })}
        </ul>
      ) : (
        <p className="dim ways-none">{energy === 'same' ? m.build_no_next_match() : energy === 'more' ? m.build_no_more_energy() : m.build_no_calmer()}</p>
      )}
    </aside>
  );
}

const oneDecimal = (n: number) => numberText(n, { minimumFractionDigits: 1, maximumFractionDigits: 1 });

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
  const key = track.key ?? '?';
  return (
    <li className="way" data-heard={isHeard || undefined} onPointerEnter={() => player.prepare(after, track, link)}>
      <button className="quiet way-hear" onClick={() => hear(pair, after.id)} aria-label={track.artist ? m.build_preview_next({ title: track.title, artist: track.artist, after: after.title, reasons: reasonList(reasons) }) : m.build_preview_next_unknown({ title: track.title, after: after.title, reasons: reasonList(reasons) })} title={`${track.title}\n${track.artist}`} aria-keyshortcuts={number < 10 ? String(number) : undefined}>
        <kbd>{number < 10 && number}</kbd>
        <Cover id={track.id} size={44} />
        <span className="way-name">
          <strong className="cut">{track.title}</strong>
          <small className="cut">{weak && <em>{weak}</em>}{weak && track.artist && <>, </>}{track.artist}</small>
        </span>
        <span className="way-fit">
          <small><b style={{ color: keyColour(track.key) }}>{key}</b> {size < 0.05 ? bpmText(track) : m.build_tempo_percent({ sign: fit.tempo > 0 ? '+' : '−', percent: oneDecimal(size) })}</small>
          <ReasonBars reasons={reasons} />
        </span>
      </button>
      {of === 'library' ? (
        <button className="quiet icon" onClick={() => add(after.id, track.id)} aria-label={m.build_add_after({ title: track.title, after: after.title })} title={m.explore_add_to_set()}><IconPlus size={18} stroke={1.75} /></button>
      ) : of !== 'link' ? (
        <button className="quiet icon" onClick={() => toggleLink(pair)} aria-label={m.build_link_named({ from: after.title, to: track.title })} title={place ? m.build_link_at_position({ position: place }) : m.build_link()}><IconLink size={18} stroke={1.75} /></button>
      ) : isNext ? (
        <span className="way-next" title={m.build_in_set_order()}><IconCheck size={18} stroke={1.75} aria-label={m.build_in_set_order()} /></span>
      ) : (
        <button className="quiet icon" onClick={() => route(pair)} aria-label={m.build_use_named({ from: after.title, to: track.title })} title={m.build_use_in_set()}><IconRoute size={18} stroke={1.75} /></button>
      )}
    </li>
  );
});
