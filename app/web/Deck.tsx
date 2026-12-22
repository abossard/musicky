import { IconCheck, IconChevronDown, IconChevronUp, IconPlayerPlayFilled, IconPlayerStopFilled, IconPlus } from '@tabler/icons-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { bpmText, clock } from '../core/bars';
import type { Track } from '../core/types';
import { Cover } from './Cover';
import './Deck.css';
import { Detail } from './deck/Detail';
import { useDeckKeys } from './deck/keys';
import { Overview } from './deck/Overview';
import { usePosition } from './deck/position';
import { Help } from './Help';
import { player, usePlaying } from './player';
import { act, useStore } from './store';
import { useTrackDetail } from './trackDetail';

const OPEN_KEY = 'musicky.deck.open';

/** The bottom of each screen: it shows and plays one track. */
export function Deck() {
  const track = useStore((s) => (s.current ? s.byId.get(s.current) : undefined));
  const view = useStore((s) => s.view);
  useDeckKeys();
  // Check has its own picture and its own sound.
  if (view === 'check') return <Help />;
  return (
    <section className="deck" aria-label="Deck">
      {track ? <Loaded track={track} /> : <p className="dim">The deck is empty. Choose a track in a list, and it plays here.</p>}
      <Help />
    </section>
  );
}

function Loaded({ track }: { track: Track }) {
  const detail = useTrackDetail(track);
  const isPhone = useMedia('(max-width: 700px)');
  const isTall = useMedia('(min-height: 900px)');
  const [open, setOpen] = useState(() => localStorage.getItem(OPEN_KEY) === 'yes');
  // Only a new track loads a new file. Other changes to the track do not.
  const latest = useRef(track);
  latest.current = track;
  useEffect(() => player.prepare(latest.current), [track.id]);

  const toggleOpen = () => {
    localStorage.setItem(OPEN_KEY, open ? 'no' : 'yes');
    setOpen(!open);
  };
  // On a laptop, the list of tracks needs the space more than the stems.
  const stems = !isPhone && (open || isTall);
  return (
    <>
      {open && <Detail track={track} detail={detail} />}
      <div className="deck-main" data-stems={stems}>
        <Cover id={track.id} size={isPhone ? 48 : 96} />
        <div className="deck-name">
          <h3 title={track.title}>{track.title}</h3>
          <small className="cut">{track.artist || 'Artist unknown'}</small>
        </div>
        <Facts track={track} />
        <div className="deck-actions">
          <PlayButton track={track} />
          <SetButton track={track} />
          <button className="quiet icon" aria-expanded={open} aria-controls="deck-detail" aria-label={open ? 'Show less' : 'Show more about this track'} title={open ? 'Show less' : 'Show more'} onClick={toggleOpen}>
            {open ? <IconChevronDown size={18} stroke={1.75} /> : <IconChevronUp size={18} stroke={1.75} />}
          </button>
        </div>
        <Overview track={track} lanes={detail?.lanes ?? null} stems={stems} />
      </div>
    </>
  );
}

function Facts({ track }: { track: Track }) {
  const time = useRef<HTMLSpanElement>(null);
  const show = useCallback((seconds: number) => {
    const text = clock(seconds);
    if (time.current!.textContent !== text) time.current!.textContent = text;
  }, []);
  usePosition(track, show);
  return (
    <small className="deck-numbers">
      <span>{bpmText(track)} BPM</span>
      <span>{track.key ?? 'key unknown'}</span>
      <span>{track.energy == null ? 'energy unknown' : `energy ${track.energy}`}</span>
      <span className="deck-time">
        <span ref={time} /> / {clock(track.duration)}
      </span>
    </small>
  );
}

function PlayButton({ track }: { track: Track }) {
  const { id, playing, loading } = usePlaying();
  const plays = playing && id === track.id;
  return (
    <button className="go" disabled={track.missing} aria-busy={plays && loading} aria-keyshortcuts="Space" title={track.missing ? 'Musicky cannot find the file' : undefined} onClick={() => player.toggle(track)}>
      {plays ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
      <span className="word">{plays ? 'Stop' : 'Play'}</span>
    </button>
  );
}

function SetButton({ track }: { track: Track }) {
  const inSet = useStore((s) => s.session.state.set.some((item) => item.id === track.id));
  if (inSet)
    return (
      <span className="deck-in-set">
        <IconCheck size={18} stroke={1.75} /> <span className="word">In the set</span>
      </span>
    );
  return (
    <button onClick={() => act({ type: 'add', ids: [track.id] })}>
      <IconPlus size={18} stroke={1.75} /> <span className="word">Add to set</span>
    </button>
  );
}

function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const list = matchMedia(query);
      list.addEventListener('change', changed);
      return () => list.removeEventListener('change', changed);
    },
    () => matchMedia(query).matches,
  );
}
