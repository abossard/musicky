import { IconArrowBackUp, IconCheck, IconHeadphones, IconLink, IconPlayerStopFilled, IconRoute, IconStar, IconStarFilled, IconUnlink, IconX } from '@tabler/icons-react';
import { useEffect, useEffectEvent, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { bpmText } from '../../../../core/bars';
import { changeBetween, type Change as Place } from '../../../../core/change';
import type { Link } from '../../../../core/graph';
import { keyColour } from '../../../../core/key';
import { reasonsFor } from '../../../../core/reasons';
import { count, routeOf } from '../../../../core/session';
import type { Track } from '../../../../core/types';
import { Cover } from '../../../Cover';
import { usePlaying } from '../../../player';
import { sourceOf, useStore } from '../../../store';
import { useCurve } from '../../../trackCurve';
import { useLive } from '../live/live';
import { goThere, openSteps } from '../steps';
import { closeChange, useWork } from '../look';
import { changeLink, hearOrStop, route, toggleLink } from '../pairs';
import { goOn, nextInTour } from '../walk';
import './Change.css';
import { placesOf } from './move';
import { createSurface, type Surface } from './surface';

/** How one song goes into the next one: the picture, the bars that the person can move, and what they think about it. */
export function Change({ from, to }: { from: Track; to: Track }) {
  const link = useStore((s) => s.graph.link(from.id, to.id));
  // In the live mode, a song can go out at a different bar than the link says.
  const coming = useLive((s) => (s.coming?.from === from.id && s.coming.to === to.id ? s.coming.change : null));
  const place = useMemo(() => coming ?? changeBetween(from, to, link), [coming, from, to, link]);
  /** While the person drags, the words follow the picture. */
  const [shaped, setShaped] = useState<Place | null>(null);
  useEffect(() => setShaped(null), [place]);
  const pair = useMemo(() => ({ from: from.id, to: to.id }), [from.id, to.id]);
  const canvas = useRef<HTMLCanvasElement>(null);
  const surface = useRef<Surface>(null);
  const [curveFrom, curveTo] = [useCurve(from.id), useCurve(to.id)];

  const onDone = useEffectEvent((change: Place) => changeLink(pair, placesOf(from, to, change)));
  useEffect(() => {
    const made = createSurface(canvas.current!, { onShape: setShaped, onDone: (change) => onDone(change) });
    surface.current = made;
    return () => made.dispose();
  }, []);
  useEffect(() => {
    const song = (track: Track, curve: ArrayBuffer | null) => ({ track, source: sourceOf(track.id) ?? track, curve });
    surface.current!.show({ from: song(from, curveFrom), to: song(to, curveTo), change: place });
  }, [from, to, curveFrom, curveTo, place]);

  const now = shaped ?? place;
  return (
    <div className="change-panel">
      <div className="change-songs">
        <Song track={from} text={`goes out at bar ${now.out + 1}`} />
        <Song track={to} text={`starts at bar ${now.in + 1}, ${count(now.bars, 'bar')} together`} />
      </div>
      <canvas ref={canvas} className="change-picture" role="img" aria-label={`${from.title} goes out at bar ${now.out + 1}. ${to.title} starts at its bar ${now.in + 1}. Both play for ${count(now.bars, 'bar')}.`} />
      <Verdict from={from} to={to} link={link} />
    </div>
  );
}

function Song({ track, text }: { track: Track; text: string }) {
  return (
    <div className="change-song">
      <Cover id={track.id} size={64} />
      <div>
        <strong className="cut" title={track.title}>{track.title}</strong>
        <small className="cut">{track.artist || 'Artist unknown'}</small>
        <small className="cut"><b style={{ color: keyColour(track.key) }}>{track.key ?? 'no key'}</b> {bpmText(track)}, {text}</small>
      </div>
    </div>
  );
}

const RATINGS = [[1, 'It works'], [2, 'Good'], [3, 'Magic']] as const;

/** The reasons, the opinion of the person, and what comes next. */
function Verdict({ from, to, link }: { from: Track; to: Track; link: Link | undefined }) {
  const pair = { from: from.id, to: to.id };
  const state = useStore((s) => s.session.state);
  const graph = useStore((s) => s.graph);
  const tour = useWork((w) => w.tour);
  const { playing, mode, id } = usePlaying();
  const plays = playing && (mode === 'transition' || mode === 'live') && (id === from.id || id === to.id);
  const isOnRoute = !goThere(state, pair);
  const isPlaced = link != null && (link.out != null || link.in != null || link.bars != null);
  const left = tour ? openSteps(state, graph).length : 0;
  const isInSet = [from.id, to.id].every((song) => state.set.some((s) => s.id === song));
  const isLast = routeOf(state.set).at(-1)?.id === from.id;

  return (
    <div className="change-side">
      <ul className="change-reasons">
        {reasonsFor(from, to, link).map((r) => <li key={r.of} data-grade={r.grade}>{r.text}</li>)}
      </ul>
      <div className="change-opinion">
        <span className="change-stars" role="radiogroup" aria-label="How good is this change?">
          {RATINGS.map(([rating, name]) => (
            <button key={rating} className="quiet icon" role="radio" aria-checked={link?.rating === rating} aria-label={name} title={name} onClick={() => changeLink(pair, { rating })}>
              {link && link.rating >= rating ? <IconStarFilled size={18} /> : <IconStar size={18} stroke={1.75} />}
            </button>
          ))}
        </span>
        <Note key={`${from.id}>${to.id}`} text={link?.note ?? ''} onSave={(note) => changeLink(pair, { note })} />
        {isPlaced && (
          <button className="quiet icon" onClick={() => changeLink(pair, { out: null, in: null, bars: undefined })} aria-label="Musicky chooses the bars again" title="You moved the bars. Musicky chooses them again.">
            <IconArrowBackUp size={18} stroke={1.75} />
          </button>
        )}
      </div>
      <div className="change-actions">
        <button onClick={() => hearOrStop(pair)} aria-keyshortcuts="Space" title="Space">
          {plays ? <IconPlayerStopFilled size={18} /> : <IconHeadphones size={18} stroke={1.75} />}{plays ? 'Stop' : 'Hear'}
        </button>
        {link ? (
          <button className="icon" onClick={() => toggleLink(pair)} aria-label="Remove the link" title="Remove the link"><IconUnlink size={18} stroke={1.75} /></button>
        ) : tour ? (
          <button onClick={() => nextInTour(pair)} aria-keyshortcuts="N" title="N">Next</button>
        ) : null}
        {!link ? (
          <button className="go" onClick={() => goOn(pair)} aria-keyshortcuts="Enter" title="Enter"><IconLink size={18} stroke={1.75} />{tour ? `Link, ${left > 1 ? `${left - 1} to go` : 'the last one'}` : isInSet && !isLast ? 'Link' : 'Link and go on'}</button>
        ) : tour ? (
          <button className="go" onClick={() => goOn(pair)} aria-keyshortcuts="Enter" title="Enter">{left ? `Next, ${left} to go` : 'Done'}</button>
        ) : isOnRoute ? (
          <span className="change-on"><IconCheck size={18} stroke={1.75} />On the route</span>
        ) : (
          <button className="go" onClick={() => route(pair)} title="R"><IconRoute size={18} stroke={1.75} />The route goes here</button>
        )}
      </div>
      <button className="quiet icon change-close" onClick={closeChange} aria-label="Close the change" title="Close (Esc)"><IconX size={18} stroke={1.75} /></button>
    </div>
  );
}

function Note({ text, onSave }: { text: string; onSave: (text: string) => void }) {
  const save = (field: HTMLInputElement) => field.value.trim() !== text && onSave(field.value.trim());
  const onKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
    event.stopPropagation();
    if (event.key === 'Enter') event.currentTarget.blur();
    if (event.key !== 'Escape') return;
    event.currentTarget.value = text;
    event.currentTarget.blur();
  };
  return <input key={text} type="text" className="change-note" defaultValue={text} maxLength={1000} placeholder="Note" aria-label="Note for this change" onBlur={(event) => save(event.currentTarget)} onKeyDown={onKeyDown} />;
}
