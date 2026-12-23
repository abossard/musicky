import { IconPlayerPlayFilled, IconPlayerStopFilled, IconStarFilled } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { Track } from '../../../core/types';
import { Cover } from '../../Cover';
import { Dialog } from '../../Dialog';
import { player, usePlaying } from '../../player';
import { act, useStore } from '../../store';
import './FileLinks.css';
import * as live from './live/live';
import { offersToShow, type Offer } from './offers';
import { m } from '../../words';

/* The links from the files of a different library. Each one waits for a yes or a no. */

export function useOffers(): Offer[] {
  const offers = useStore((s) => s.person.offers);
  const byId = useStore((s) => s.byId);
  return useMemo(() => offersToShow(offers, byId), [offers, byId]);
}

export const offersText = (offers: number) => m.build_file_link_count({ count: offers });

/** Nothing when no link waits. */
export function OfferLine({ offers, onShow }: { offers: number; onShow: () => void }) {
  if (!offers) return null;
  return (
    <div className="offer-line">
      <span className="dim">{offersText(offers)}</span>
      <button onClick={onShow}>{m.explore_offers_show()}</button>
    </div>
  );
}

const answer = (offers: Offer[], link: boolean) => act({ type: 'answerOffers', ids: offers.map((o) => o.id), link });

export function OfferDialog({ offers, onClose }: { offers: Offer[]; onClose: () => void }) {
  const list = useRef<HTMLUListElement>(null);
  /** The offer that the person hears. */
  const [heard, setHeard] = useState<string | null>(null);
  const { playing, mode } = usePlaying();
  const plays = playing && mode === 'transition' ? heard : null;
  // The sound that started here ends with the window.
  const sounds = useRef(plays);
  sounds.current = plays;
  useEffect(() => () => void (sounds.current && player.stop()), []);

  const hear = ({ id, link, from, to }: Offer) => {
    if (plays === id) return player.stop();
    if (live.isLive()) live.stop();
    setHeard(id);
    player.playTransition(from, to, link);
  };
  /** Focus goes to the same button of the next row. */
  const answerRow = (offer: Offer, row: number, link: boolean) => {
    if (plays === offer.id) player.stop();
    flushSync(() => answer([offer], link));
    const rows = list.current?.children;
    rows?.[Math.min(row, rows.length - 1)]?.querySelector<HTMLElement>(link ? '.offer-yes' : '.offer-no')?.focus();
  };

  return (
    <Dialog title={m.build_file_links()} onClose={onClose}>
      {offers.length ? (
        <div className="stack">
          <p>{m.build_file_links_intro()}</p>
          <ul className="offers" ref={list}>
            {offers.map((offer, row) => {
              const { id, link, from, to } = offer;
              const names = { from: from.title, to: to.title };
              return (
                <li key={id} className="offer">
                  <div className="offer-songs">
                    <Song track={from} />
                    <Song track={to} />
                    <small className="offer-opinion">
                      <span className="offer-stars" role="img" aria-label={m.build_stars({ count: link.rating })}>{Array.from({ length: link.rating }, (_, i) => <IconStarFilled key={i} size={14} />)}</span>
                      {link.note}
                    </small>
                  </div>
                  <div className="offer-actions">
                    <button className="quiet icon" onClick={() => hear(offer)} aria-label={plays === id ? m.deck_stop() : m.build_preview_named(names)} title={plays === id ? m.deck_stop() : m.build_preview_transition()}>
                      {plays === id ? <IconPlayerStopFilled size={18} /> : <IconPlayerPlayFilled size={18} />}
                    </button>
                    <button className="offer-yes" onClick={() => answerRow(offer, row, true)} aria-label={m.build_link_named(names)}>{m.build_link()}</button>
                    <button className="quiet offer-no" onClick={() => answerRow(offer, row, false)} aria-label={m.build_reject_link_named(names)}>{m.build_reject()}</button>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="offer-all">
            <button onClick={() => answer(offers, true)}>{m.build_link_all({ count: offers.length })}</button>
            <button className="quiet" onClick={() => answer(offers, false)}>{m.build_reject_all()}</button>
          </div>
        </div>
      ) : (
        <div className="stack">
          <p role="status">{m.build_links_reviewed()}</p>
          <div className="offer-all"><button className="go" onClick={onClose} autoFocus>{m.app_close()}</button></div>
        </div>
      )}
    </Dialog>
  );
}

function Song({ track }: { track: Track }) {
  return (
    <div className="offer-song">
      <Cover id={track.id} size={36} />
      <span>
        <strong className="cut" title={track.title}>{track.title}</strong>
        <small className="cut">{track.artist || m.artist_unknown()}</small>
      </span>
    </div>
  );
}
