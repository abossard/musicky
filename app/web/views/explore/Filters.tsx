import { IconX } from '@tabler/icons-react';
import { count } from '../../../core/session';
import { act } from '../../store';
import type { Result, Search } from './useSearch';

interface Props {
  search: Search;
  result: Result;
  change(part: Partial<Search>): void;
  /** Take away all filters, also the folders of the session. */
  onClear(): void;
}

/** The filters that are on, each with a cross, and the list to choose from when it is open. */
export function Filters({ search, result, change, onClear }: Props) {
  const { artist, tags, text } = search;
  const { folders, hidden } = result;
  const toggleTag = (tag: string) => change({ tags: tags.includes(tag) ? tags.filter((t) => t !== tag) : [...tags, tag] });
  const active = [
    ...(folders.length ? [{ text: folders.length === 1 ? `Folder ${folders[0]}` : count(folders.length, 'folder'), remove: () => act({ type: 'scope', folders: [] }) }] : []),
    ...(artist ? [{ text: artist, remove: () => change({ artist: null }) }] : []),
    ...tags.map((tag) => ({ text: tag, remove: () => toggleTag(tag) })),
  ];
  const words = [...result.tags, ...result.genres];
  return (
    <>
      {active.length > 0 && (
        <div className="row active-filters" role="group" aria-label="Filters that are on">
          {active.map((filter) => (
            <button key={filter.text} title="Remove this filter" onClick={filter.remove}><span className="cut">{filter.text}</span><IconX size={16} stroke={1.75} /></button>
          ))}
          {text && hidden > 0 && result.found.length > 0 && <button className="quiet" onClick={onClear}>{hidden} more in all music</button>}
        </div>
      )}
      {search.filterOpen && (
        <div id="filters" className="filters">
          {words.length > 0 && (
            <div className="row tag-filter" role="group" aria-label="Tags and genres">
              {words.map(({ tag, count: n }) => (
                <button key={tag} aria-pressed={tags.includes(tag)} onClick={() => toggleTag(tag)}>{tag} <small>{n}</small></button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
