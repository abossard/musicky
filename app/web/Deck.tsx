import { IconArrowBackUp, IconCheck, IconGridDots, IconPlayerPlayFilled, IconPlayerStopFilled, IconPlus } from '@tabler/icons-react';
import { useCallback, useEffect, useRef } from 'react';
import { bpmText, clock } from '../core/bars';
import type { Track } from '../core/types';
import { ArtistNames } from './artist';
import { Cover } from './Cover';
import './Deck.css';
import { bringBack } from './deck/edit';
import { editing, openOf, useOpen } from './deck/editing';
import { GridPanel } from './deck/GridPanel';
import { openGrid, showsTrack, useDeckKeys } from './deck/keys';
import { usePosition } from './deck/position';
import { SectionMenu } from './deck/SectionMenu';
import { Tags } from './deck/Tags';
import { useMedia } from './deck/useMedia';
import { Volume } from './deck/Volume';
import { Wave } from './deck/Wave';
import { Help } from './Help';
import { player, usePlaying } from './player';
import { act, changedOf, useStore } from './store';
import { Change } from './views/build/change/Change';

/** The bottom of each screen: it shows and plays one track, and the person edits its sections and its beat grid there. */
export function Deck() {
  const track = useStore((s) => (s.current ? s.byId.get(s.current) : undefined));
  const view = useStore((s) => s.view);
  /** Two songs are in focus in Build, so the deck shows how one goes into the other. */
  const from = useStore((s) => s.byId.get(s.change?.from ?? ''));
  const into = useStore((s) => s.byId.get(s.change?.to ?? ''));
  useDeckKeys();
  const isHere = useStore(showsTrack);
  useEffect(() => {
    if (!isHere) editing.close();
  }, [isHere]);
  if (view === 'check') return <Help />;
  return (
    <section className="deck" aria-label="Deck">
      {!isHere && from && into ? <Change from={from} to={into} /> : track ? <Loaded track={track} /> : <p className="dim">The deck is empty. Choose a track in a list, and it plays here.</p>}
      <Help />
    </section>
  );
}

function Loaded({ track }: { track: Track }) {
  const isSmall = useMedia('(max-width: 900px)');
  const open = useOpen();
  // Only a new track loads a new file. Other changes to the track do not.
  const latest = useRef(track);
  latest.current = track;
  useEffect(() => {
    player.prepare(latest.current);
    // The beat grid stays open, so that the person can go through many tracks. A section belongs to one track.
    return () => {
      if (openOf(editing.now()).is === 'section') editing.close();
    };
  }, [track.id]);

  return (
    <>
      {open.is === 'section' && <SectionMenu track={track} section={open.section} />}
      {open.is === 'grid' && <GridPanel track={track} clicks={open.clicks} />}
      <div className="deck-main">
        <div className="deck-info">
          <Cover id={track.id} size={isSmall ? 48 : 92} opens />
          <div className="deck-name">
            <h3 title={track.title}>{track.title}</h3>
            <small className="cut"><ArtistNames track={track} /><Release track={track} /></small>
          </div>
          <Facts track={track} />
          <div className="deck-actions">
            <PlayButton track={track} />
            <SetButton track={track} />
          </div>
          <div className="deck-actions deck-more">
            <button className="icon" aria-pressed={open.is === 'grid'} aria-keyshortcuts="G" aria-label="Beat grid" title="Beat grid (G)" onClick={open.is === 'grid' ? editing.close : openGrid}>
              <IconGridDots size={18} stroke={1.75} />
            </button>
            <Tags track={track} />
            <Volume />
          </div>
        </div>
        <Wave track={track} />
      </div>
    </>
  );
}

/** Year, genre and label. The click on the picture shows all of it. */
function Release({ track: { release, genres = [] } }: { track: Track }) {
  const text = [release?.year, ...genres.slice(0, 2), release?.label].filter(Boolean).join(' · ');
  return text && <span className="deck-release cut" title={text}>{text}</span>;
}

const NAMES = { grid: 'Beat grid', sections: 'Sections' } as const;

function Facts({ track }: { track: Track }) {
  const time = useRef<HTMLSpanElement>(null);
  const show = useCallback((seconds: number) => {
    const text = clock(seconds);
    if (time.current!.textContent !== text) time.current!.textContent = text;
  }, []);
  usePosition(track, show);
  const changed = useStore(() => changedOf(track.id)).filter((part) => part === 'grid' || part === 'sections');
  return (
    <div className="deck-facts">
      <span>{bpmText(track)}<span className="deck-unit"> BPM</span></span>
      <span>{track.key ?? 'key unknown'}</span>
      <span>{track.energy == null ? 'energy unknown' : `energy ${track.energy}`}</span>
      <span className="deck-time">
        <span ref={time} /> / {clock(track.duration)}
      </span>
      {changed.length > 0 && (
        <button className="deck-changed" title="Bring back the original of the beat grid and of all sections" onClick={() => bringBack(track)}>
          <span className="cut">{changed.map((part, i) => (i ? NAMES[part].toLowerCase() : NAMES[part])).join(' and ')} changed by you</span>
          <span className="deck-original">
            <IconArrowBackUp size={16} stroke={1.75} /> Original
          </span>
        </button>
      )}
    </div>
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
