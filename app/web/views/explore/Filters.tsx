import { IconX } from '@tabler/icons-react';
import { Fragment, useEffect, useRef } from 'react';
import { count } from '../../../core/session';
import { act } from '../../store';
import { usePad } from '../../toggleTag';
import { watchLongPress } from './longPress';
import { OfferReturn } from './Offers';
import type { Result, Search } from './useSearch';

interface Props {
  search: Search;
  result: Result;
  change(part: Partial<Search>): void;
  /** Take away all filters, also the folders of the session. */
  onClear(): void;
  onSuggest(): void;
}

/** The filters that are on, each with a cross, and the list to choose from when it is open. */
export function Filters({ search, result, change, onClear, onSuggest }: Props) {
  const { artist, tags, without, noTag, text, offer } = search;
  /** The songs with the word are the start songs, and the list shows only songs without it. */
  const moreLike = (word: string) => {
    const like = result.inFolders.filter((t) => t.tags.includes(word) || t.genres?.includes(word)).map((t) => t.id);
    change({ sort: 'like', like, likeWord: word, tags: tags.filter((t) => t !== word), without: [...without, word] });
  };
  const { folders, hidden } = result;
  const active: { text: string; remove(): void; more?(): void }[] = [
    ...(folders.length ? [{ text: folders.length === 1 ? `Folder ${folders[0]}` : count(folders.length, 'folder'), remove: () => act({ type: 'scope', folders: [] }) }] : []),
    ...(noTag ? [{ text: 'No tag', remove: () => change({ noTag: false }) }] : []),
    ...(artist ? [{ text: artist, remove: () => change({ artist: null }) }] : []),
    ...(offer ? [{ text: `${offer} from VirtualDJ`, remove: () => change({ offer: null }) }] : []),
    ...tags.map((tag) => ({ text: tag, remove: () => change({ tags: tags.filter((t) => t !== tag) }), more: () => moreLike(tag) })),
    ...without.map((tag) => ({ text: `without ${tag}`, remove: () => change({ without: without.filter((t) => t !== tag) }) })),
  ];
  return (
    <>
      {active.length > 0 && (
        <div className="row active-filters" role="group" aria-label="Filters that are on">
          {active.map((filter) => (
            <Fragment key={filter.text}>
              <button title="Remove this filter" onClick={filter.remove}><span className="cut">{filter.text}</span><IconX size={16} stroke={1.75} /></button>
              {filter.more && <button className="quiet more-like" title={`Find songs that sound like the songs with ${filter.text}`} onClick={filter.more}>More like these</button>}
            </Fragment>
          ))}
          {text && hidden > 0 && result.found.length > 0 && <button className="quiet" onClick={onClear}>{hidden} more in all music</button>}
        </div>
      )}
      {search.filterOpen && <Choice search={search} result={result} change={change} onSuggest={onSuggest} />}
    </>
  );
}

/** A click wants the word. Option and click, or a hold on a touch screen, hides the tracks with the word. */
function Choice({ search: { tags, without, noTag }, result, change, onSuggest }: Omit<Props, 'onClear'>) {
  const pad = usePad();
  const box = useRef<HTMLDivElement>(null);
  const want = (word: string) => {
    if (without.includes(word)) return change({ without: without.filter((t) => t !== word) });
    change({ tags: tags.includes(word) ? tags.filter((t) => t !== word) : [...tags, word] });
  };
  const hide = (word: string) =>
    change(without.includes(word) ? { without: without.filter((t) => t !== word) } : { without: [...without, word], tags: tags.filter((t) => t !== word) });

  const newestHide = useRef(hide);
  useEffect(() => void (newestHide.current = hide));
  useEffect(() => {
    const press = watchLongPress(box.current!, (event) => {
      const word = (event.target as Element).closest<HTMLElement>('[data-word]')?.dataset.word;
      if (word) newestHide.current(word);
    });
    return press.stop;
  }, []);

  const counts = new Map([...result.genres, ...result.tags].map(({ tag, count: n }) => [tag, n]));
  const placed = new Set(pad.flatMap((row) => row.words));
  const groups = [
    ...pad.map((row) => ({ name: row.name, label: row.name, words: row.words.filter((w) => w !== null && counts.has(w)) as string[] })),
    { name: '', label: 'Tags and genres', words: [...new Set([...result.tags, ...result.genres].map((t) => t.tag))].filter((w) => !placed.has(w)) },
  ];
  return (
    <div id="filters" ref={box} className="filters">
      {(result.untagged > 0 || noTag) && (
        <div className="row tag-filter">
          <button aria-pressed={noTag} onClick={() => change({ noTag: !noTag })}>No tag <small>{result.untagged}</small></button>
          <button className="quiet" title="Choose songs without a tag that sound alike" onClick={onSuggest}>Suggest a group</button>
        </div>
      )}
      <OfferReturn words={result.offers.length} />
      {groups.map(({ name, label, words }) => words.length > 0 && (
        <div key={label} className="row tag-filter" role="group" aria-label={label}>
          {name && <small className="filter-row">{name}</small>}
          {words.map((word) => (
            <button
              key={word}
              data-word={word}
              data-without={without.includes(word) || undefined}
              aria-label={without.includes(word) ? `without ${word}` : undefined}
              aria-pressed={tags.includes(word)}
              title="Option and click: without this word"
              onClick={(event) => (event.altKey ? hide(word) : want(word))}
            >
              <span>{word}</span> <small>{counts.get(word)}</small>
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
