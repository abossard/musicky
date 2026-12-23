import { IconX } from '@tabler/icons-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react';
import { keepWord, knownWords, offeredWords, placeWord, removeWord, renameWord, spellingOf, wordsOf } from '../../../core/tags';
import type { PadRow, Track, TrackId } from '../../../core/types';
import { isForView } from '../../focus';
import { player } from '../../player';
import { Rich } from '../../Rich';
import { act, getState, load, useStore } from '../../store';
import { toggleTag, usePad } from '../../toggleTag';
import { useMenu } from '../build/Menu';
import { lineStore, useLine } from './line';
import { watchLongPress } from './longPress';
import { takeSoundStart } from './padStart';
import './Pad.css';
import { m, textOf } from '../../words';

/** The keys of the places, row after row, by their position on the keyboard. */
const CODES = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB'];
const PER_ROW = 5;

/** What the pad asks the person now. */
type Question =
  | { is: 'word'; row: number; place: number }
  | { is: 'rename'; word: string; row: number; place: number }
  | { is: 'row'; row: number };

interface Props {
  listed: Track[];
  chosen: Track[];
  /** The list shows only the chosen tracks. */
  only: boolean;
  onOnly(only: boolean): void;
  onAdd(tracks: Track[]): void;
  onClear(): void;
  onClose(): void;
  /** "Add to the set" is the main action of the view. */
  main: boolean;
}

/** The strip with the words of the person. It gives them to the chosen tracks, or else to the line with the frame. */
export function Pad({ listed, chosen, only, onOnly, onAdd, onClear, onClose, main }: Props) {
  const tracks = useStore((s) => s.tracks);
  const set = useStore((s) => s.session.state.set);
  const pad = usePad();
  const line = useLine();
  const letters = useLetters();
  const [question, setQuestion] = useState<Question | null>(null);
  const [menu, openMenu] = useMenu();
  const strip = useRef<HTMLDivElement>(null);
  const counts = useMemo(() => wordsOf(tracks), [tracks]);
  const answered = useStore((s) => s.person.answered);

  const current = listed.find((t) => t.id === line);
  const target = chosen.length ? chosen : current ? [current] : [];
  const offers = chosen.length || !current ? [] : offeredWords([current], { answered });
  const inSet = new Set(set.map((item) => item.id));
  const fresh = chosen.filter((t) => !inSet.has(t.id));
  /** The line can be new since the last picture, when a key follows Down at once. */
  const targetNow = (): TrackId[] => {
    if (chosen.length) return chosen.map((t) => t.id);
    const at = lineStore.get();
    return at && listed.some((t) => t.id === at) ? [at] : [];
  };

  // The frame is always on a line of the list. When the person opens the pad and nothing plays, this line starts.
  useEffect(() => {
    const at = listed.find((t) => t.id === lineStore.get()) ?? listed[0];
    if (!at) return;
    const { playing, mode, id } = player.state();
    if (at.id !== lineStore.get()) {
      lineStore.set(at.id);
      if (!playing) load(at.id);
    }
    if (!takeSoundStart()) return;
    const sounding = id ? getState().byId.get(id) : undefined;
    // The drops go from song to song by themselves. Here the sound stays in the song.
    if (playing && mode !== 'track' && sounding) player.play(sounding, player.time());
    if (playing) return;
    load(at.id);
    player.play(at);
  }, [listed]);

  const press = (row: number, place: number) => {
    const word = pad[row].words[place];
    if (!word) return setQuestion({ is: 'word', row, place });
    const ids = targetNow();
    if (ids.length) toggleTag(ids, word);
  };

  const onKey = (event: KeyboardEvent) => {
    if (!isForView(event)) return;
    const at = CODES.indexOf(event.code);
    if (event.key === 'Escape') (chosen.length ? onClear : onClose)();
    else if (at >= 0) {
      if (!event.repeat) press(Math.floor(at / PER_ROW), at % PER_ROW);
    } else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  const newestKey = useRef(onKey);
  useLayoutEffect(() => void (newestKey.current = onKey));
  useEffect(() => {
    const listen = (event: KeyboardEvent) => newestKey.current(event);
    addEventListener('keydown', listen, true);
    return () => removeEventListener('keydown', listen, true);
  }, []);

  const openPlaceMenu = (button: HTMLElement, row: number, place: number) => {
    const word = pad[row].words[place];
    if (!word) return;
    const songs = counts.get(word) ?? 0;
    const items = [
      { label: m.explore_slot_replace(), run: () => setQuestion({ is: 'word', row, place }) },
      { label: m.explore_slot_clear(), run: () => act(placeWord(pad, row, place, null)) },
      { label: m.explore_slot_rename({ count: songs }), run: () => setQuestion({ is: 'rename', word, row, place }) },
      { label: m.explore_slot_remove({ count: songs }), run: () => act(removeWord(getState().tracks, pad, word)) },
    ];
    openMenu(button, items);
  };

  /** A hold on a touch screen does what the right click and the double click do. */
  const onHold = (element: Element) => {
    const button = element.closest<HTMLElement>('[data-place]');
    if (button) return afterRelease(() => openPlaceMenu(button, ...(button.dataset.place!.split('.').map(Number) as [number, number])));
    const name = element.closest<HTMLElement>('[data-row]');
    if (name) setQuestion({ is: 'row', row: Number(name.dataset.row) });
  };
  const newestHold = useRef(onHold);
  useEffect(() => void (newestHold.current = onHold));
  useEffect(() => {
    const hold = watchLongPress(strip.current!, (event) => newestHold.current(event.target as Element));
    return hold.stop;
  }, []);

  const answer = (text: string) => {
    if (!question) return;
    setQuestion(null);
    // The name of a row is not a word on a song, so the person writes it as they like.
    const word = question.is === 'row' ? text.trim() : spellingOf(text, knownWords(tracks, pad));
    if (!word) return;
    // A row with a standard name keeps it in each language when the person does not edit it.
    if (question.is === 'row' && word === textOf(pad[question.row].name)) return;
    if (question.is === 'row') act({ type: 'padRow', row: question.row, to: { ...pad[question.row], name: word } });
    else if (question.is === 'word') act(placeWord(pad, question.row, question.place, word));
    else act(renameWord(getState().tracks, pad, question.word, text));
  };

  return (
    <div ref={strip} className="pad" role="group" aria-label={m.explore_pad()}>
      <div className="pad-head">
        {chosen.length ? (
          <>
            <button aria-pressed={only} title={only ? m.explore_show_all_title() : m.explore_show_selected_title()} onClick={() => onOnly(!only)}>{m.explore_selected_count({ count: chosen.length })}</button>
            <button className={main ? 'go' : undefined} disabled={!fresh.length} onClick={() => onAdd(fresh)}>{fresh.length ? m.explore_add_count({ count: fresh.length }) : m.explore_all_in_set()}</button>
            <button className="quiet" title={m.explore_clear_title()} onClick={onClear}>{m.explore_clear()}</button>
          </>
        ) : (
          <p className="pad-target cut">
            {current ? <Rich text={m.explore_pad_target({ title: current.title })} parts={{ b: (inside) => <strong title={current.title}>{inside}</strong> }} /> : m.explore_pad_select()}
          </p>
        )}
        {offers.length > 0 && (
          <div className="pad-offers scroll" role="group" aria-label={m.explore_from_virtualdj()}>
            {offers.map(({ word, songs }) => (
              <button key={word} className="offered" title={m.explore_offer_add_title({ tag: word })} onClick={() => act(keepWord(songs, word, word, knownWords(tracks, pad)))}>{word}</button>
            ))}
          </div>
        )}
        <AddTag target={target} words={() => knownWords(tracks, pad)} />
        <button className="quiet icon" aria-label={m.app_close()} title={m.explore_pad_close_title()} onClick={onClose}><IconX size={18} stroke={1.75} /></button>
      </div>
      <div className="pad-rows">
        {pad.map((row, r) => (
          <div key={r} className="pad-row" role="group" aria-label={textOf(row.name)}>
            {question?.is === 'row' && question.row === r ? (
              <RowName name={textOf(row.name)} onName={answer} onLeave={() => setQuestion(null)} />
            ) : (
              <button
                className="quiet pad-name cut"
                data-row={r}
                title={m.explore_row_rename_title()}
                onDoubleClick={() => setQuestion({ is: 'row', row: r })}
                onClick={(event) => event.detail === 0 && setQuestion({ is: 'row', row: r })}
              >
                {textOf(row.name)}
              </button>
            )}
            <div className="pad-places">
              {row.words.map((word, p) => (
                <Place
                  key={p}
                  row={row}
                  at={`${r}.${p}`}
                  word={word}
                  letter={letters(CODES[r * PER_ROW + p])}
                  songs={word ? (counts.get(word) ?? 0) : 0}
                  has={word ? target.filter((t) => t.tags.includes(word)).length : 0}
                  of={target.length}
                  onPress={() => press(r, p)}
                  onMenu={(button) => openPlaceMenu(button, r, p)}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
      {menu}
      {question && question.is !== 'row' && (
        <Ask
          key={`${question.is}.${question.row}.${question.place}`}
          at={`${question.row}.${question.place}`}
          label={question.is === 'rename' ? m.explore_new_name({ tag: question.word }) : m.explore_new_tag()}
          start={question.is === 'rename' ? question.word : ''}
          offers={question.is === 'word' ? [...counts].filter(([word]) => !pad.some((row) => row.words.includes(word))).sort((a, b) => b[1] - a[1]) : []}
          onAnswer={answer}
          onClose={() => setQuestion(null)}
        />
      )}
    </div>
  );
}

/** A menu that opens while a button or a finger is down closes again when it comes up. */
const afterRelease = (run: () => void) => addEventListener('pointerup', () => setTimeout(run), { once: true, capture: true });

interface PlaceProps {
  row: PadRow;
  /** "row.place", both from 0. */
  at: string;
  word: string | null;
  letter: string;
  /** The number of songs with the word. */
  songs: number;
  /** How many of the target tracks have it. */
  has: number;
  of: number;
  onPress(): void;
  onMenu(button: HTMLElement): void;
}

function Place({ row, at, word, letter, songs, has, of, onPress, onMenu }: PlaceProps) {
  const onContextMenu = (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    const button = event.currentTarget;
    if (event.buttons) afterRelease(() => onMenu(button));
    else onMenu(button);
  };
  if (!word)
    return (
      <button className="place empty" data-place={at} aria-label={m.explore_slot_empty({ row: textOf(row.name), key: letter })} title={m.explore_slot_empty_title()} onClick={onPress}>
        <kbd>{letter}</kbd>
        <span>+</span>
      </button>
    );
  return (
    <button
      className="place"
      data-place={at}
      aria-label={word}
      aria-keyshortcuts={letter}
      aria-pressed={!has ? false : has === of ? true : 'mixed'}
      title={m.explore_slot_tag_title({ tag: word, count: songs })}
      onClick={onPress}
      onContextMenu={onContextMenu}
    >
      <kbd>{letter}</kbd>
      <small>{songs}</small>
      <span className="cut">{word}</span>
    </button>
  );
}

/** A word that the person writes goes to the target tracks. */
function AddTag({ target, words }: { target: Track[]; words: () => string[] }) {
  const [text, setText] = useState('');
  const add = (event: FormEvent) => {
    event.preventDefault();
    const word = spellingOf(text, words());
    if (!word || !target.length) return;
    if (!target.every((t) => t.tags.includes(word))) toggleTag(target.map((t) => t.id), word);
    setText('');
  };
  return (
    <form className="pad-add" onSubmit={add}>
      <input type="text" aria-label={m.explore_add_tag()} placeholder={m.explore_add_tag()} value={text} maxLength={40} list="pad-words" onChange={(event) => setText(event.target.value)} />
      <datalist id="pad-words">{text && words().map((word) => <option key={word} value={word} />)}</datalist>
    </form>
  );
}

function RowName({ name, onName, onLeave }: { name: string; onName(name: string): void; onLeave(): void }) {
  const [text, setText] = useState(name);
  return (
    <form
      className="pad-name"
      onSubmit={(event) => {
        event.preventDefault();
        onName(text);
      }}
    >
      <input type="text" aria-label={m.explore_row_name()} value={text} maxLength={30} autoFocus onFocus={(event) => event.target.select()} onChange={(event) => setText(event.target.value)} onBlur={onLeave} onKeyDown={(event) => event.key === 'Escape' && onLeave()} />
    </form>
  );
}

interface AskProps {
  /** The "row.place" that asks. The field opens above it. */
  at: string;
  label: string;
  start: string;
  offers: [string, number][];
  onAnswer(word: string): void;
  onClose(): void;
}

/** A small panel above a place: a field, and the words that have no place yet. Escape and a click outside close it. */
function Ask({ at, label, start, offers, onAnswer, onClose }: AskProps) {
  const panel = useRef<HTMLDivElement>(null);
  const [text, setText] = useState(start);
  useLayoutEffect(() => {
    const element = panel.current!;
    element.showPopover();
    const place = document.querySelector(`.pad [data-place="${at}"]`)!.getBoundingClientRect();
    element.style.left = `${Math.max(8, Math.min(place.left, innerWidth - element.offsetWidth - 8))}px`;
    element.style.bottom = `${innerHeight - place.top + 6}px`;
    element.querySelector('input')!.select();
  }, [at]);
  return (
    <div ref={panel} popover="auto" role="dialog" aria-label={label} className="pad-ask" onToggle={(event) => event.newState === 'closed' && onClose()}>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onAnswer(text);
        }}
      >
        <input type="text" aria-label={label} placeholder={label} value={text} maxLength={40} autoFocus onChange={(event) => setText(event.target.value)} />
      </form>
      {offers.length > 0 && (
        <div className="row scroll" role="group" aria-label={m.explore_tags_without_slot()}>
          {offers.map(([word, songs]) => (
            <button key={word} onClick={() => onAnswer(word)}>{word} <small>{songs}</small></button>
          ))}
        </div>
      )}
    </div>
  );
}

/** The letter that the keyboard of the person has at this position. Without the answer of the browser, the letter of the US keyboard. */
function useLetters(): (code: string) => string {
  const [layout, setLayout] = useState<ReadonlyMap<string, string> | null>(null);
  useEffect(() => {
    const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } };
    void keyboard?.getLayoutMap?.().then(setLayout, () => undefined);
  }, []);
  return (code) => layout?.get(code)?.toUpperCase() ?? code.slice(3);
}
