import { IconX } from '@tabler/icons-react';
import { useMemo, useState, useSyncExternalStore, type FormEvent } from 'react';
import { inScope } from '../../../core/session';
import { withoutCopies } from '../../../core/songs';
import { keepWord, knownWords, offeredWords, refuseWord, type WordOffer } from '../../../core/tags';
import type { Track } from '../../../core/types';
import { Rich } from '../../Rich';
import { act, getState, useStore } from '../../store';
import { usePad } from '../../toggleTag';
import { show } from './useSearch';
import { m } from '../../words';

/* The words of VirtualDJ that wait for a yes or a no. */

/* The strip stays hidden until the next start of the app. */
let hidden = false;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
function setStripHidden(value: boolean) {
  hidden = value;
  listeners.forEach((listener) => listener());
}
const useStripHidden = () => useSyncExternalStore(subscribe, () => hidden);

/** The line of dashed words above the list. */
export function OfferStrip({ offers, onOpen }: { offers: WordOffer[]; onOpen(word: string): void }) {
  if (useStripHidden() || !offers.length) return null;
  return (
    <div className="offer-strip" role="group" aria-label={m.explore_from_virtualdj()}>
      <small>{m.explore_from_virtualdj()}</small>
      <div className="offer-words scroll">
        {offers.map(({ word, songs }) => (
          <button key={word} className="offered" onClick={() => onOpen(word)}>{word} <small>{songs.length}</small></button>
        ))}
      </div>
      <button className="quiet icon" aria-label={m.explore_offers_hide()} title={m.explore_offers_hide_title()} onClick={() => setStripHidden(true)}><IconX size={16} stroke={1.75} /></button>
    </div>
  );
}

interface BarProps {
  offer: WordOffer;
  /** The songs of the list. */
  listed: Track[];
  chosen: Track[];
  onAnswered(): void;
}

/** The answer for one word: keep it, under this name or a different one, or not. */
export function OfferBar({ offer: { word, songs }, listed, chosen, onAnswered }: BarProps) {
  const pad = usePad();
  const [as, setAs] = useState(word);
  const target = useMemo(() => {
    const open = new Set(songs.map((t) => t.id));
    return (chosen.length ? chosen : listed).filter((t) => open.has(t.id));
  }, [songs, listed, chosen]);
  const answer = (keep: boolean) => {
    act(keep ? keepWord(target, word, as, knownWords(getState().tracks, pad)) : refuseWord(target, word));
    onAnswered();
  };
  const keep = (event: FormEvent) => {
    event.preventDefault();
    if (target.length && as.trim()) answer(true);
  };
  return (
    <form className="offer-bar" aria-label={m.explore_offer_label({ tag: word })} onSubmit={keep}>
      <label>
        <Rich text={m.explore_offer_mark({ tag: word })} parts={{ b: (inside) => <strong className="cut">{inside}</strong> }} />
      </label>
      <input type="text" aria-label={m.explore_offer_name()} value={as} maxLength={40} onChange={(event) => setAs(event.target.value)} />
      <button className="go" disabled={!target.length || !as.trim()}>{chosen.length ? m.explore_offer_keep_selected({ count: target.length }) : m.explore_offer_keep({ count: target.length })}</button>
      <button type="button" className="quiet" disabled={!target.length} onClick={() => answer(false)}>{m.explore_offer_reject()}</button>
    </form>
  );
}

/** The line in the filters that brings the strip back. */
export function OfferReturn({ words }: { words: number }) {
  if (!useStripHidden() || !words) return null;
  return (
    <div className="row tag-filter">
      <button onClick={() => setStripHidden(false)}>{m.explore_offers_return()} <small>{words}</small></button>
    </div>
  );
}

/** Explore with the strip, and without filters. */
function showOffers() {
  setStripHidden(false);
  show({});
}

/** The line in Collect. Nothing when no word waits. */
export function OfferLine() {
  const tracks = useStore((s) => s.tracks);
  const scope = useStore((s) => s.session.state.scope);
  const set = useStore((s) => s.session.state.set);
  const answered = useStore((s) => s.person.answered);
  const songs = useMemo(() => {
    const inFolders = withoutCopies(tracks.filter((t) => inScope(t, { scope })), new Set(set.map((item) => item.id)));
    return new Set(offeredWords(inFolders, { answered }).flatMap((offer) => offer.songs)).size;
  }, [tracks, scope, set, answered]);
  if (!songs) return null;
  return (
    <div className="row word-line">
      <span className="dim">{m.explore_offers_line({ count: songs })}</span>
      <button onClick={showOffers}>{m.explore_offers_show()}</button>
    </div>
  );
}
