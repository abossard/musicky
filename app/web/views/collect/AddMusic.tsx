import { IconArrowUp, IconChevronRight, IconFolder, IconX } from '@tabler/icons-react';
import { memo, useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { choose, markOf, takenOut, type Mark } from '../../../core/folderChoice';
import type { FolderChoice, FolderCount, FolderListing } from '../../../core/types';
import { api } from '../../api';
import { Dialog } from '../../Dialog';
import { attempt } from '../../notice';
import { useStore } from '../../store';
import { listOf, m } from '../../words';
import './AddMusic.css';
import { analysisTime } from './time';

const LAST = 'musicky.collect.folder';
/** After this time without a new number, in milliseconds, the old number goes away. */
const PATIENCE = 300;

const partsOf = (path: string) => path.split('/').filter(Boolean);
const nameOf = (path: string) => partsOf(path).at(-1) ?? path;
const parentOf = (path: string) => path.slice(0, path.lastIndexOf('/')) || '/';

const CLOSED = { permission: m.collect_no_permission, programs: m.collect_program_files };
function countText({ mp3s, fresh, all, closed }: FolderCount): string {
  if (closed) return CLOSED[closed]();
  if (!all) return mp3s ? m.collect_count_new_or_more({ count: fresh }) : m.collect_not_counted();
  if (!mp3s) return m.collect_no_music();
  if (!fresh) return m.collect_count_analyzed({ count: mp3s });
  return fresh === mp3s ? m.collect_count_new({ count: fresh }) : m.collect_count_new_of({ count: fresh, total: mp3s });
}

/** The person walks through the disk and chooses folders, also in different places. No analysis starts before the last button. `start` is chosen already. */
export function AddMusic({ start, onClose }: { start: FolderChoice; onClose: () => void }) {
  /** The folder that is open, and the one that was open before it. */
  const [{ here, from }, setPlace] = useState<{ here: FolderListing | null; from?: string }>({ here: null });
  const [isOpening, setOpening] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState(start);
  const [starting, setStarting] = useState(false);
  const counts = useNewIn(choice);

  const open = useCallback(async (path?: string) => {
    setOpening(true);
    try {
      const next = await api.folders(path);
      setPlace(({ here: before, from }) => ({ here: next, from: before?.path === next.path ? from : before?.path }));
      setError(null);
      return true;
    } catch (failure) {
      setError((failure as Error).message);
      return false;
    } finally {
      setOpening(false);
    }
  }, []);

  useEffect(() => {
    const first = start.folders.length ? parentOf(start.folders[0]) : (localStorage.getItem(LAST) ?? undefined);
    void open(first).then((isThere) => isThere || open());
  }, [open, start]);

  const analyze = async () => {
    setStarting(true);
    const job = await attempt(() => api.startJob('analyze', choice));
    setStarting(false);
    if (!job) return;
    if (here) localStorage.setItem(LAST, here.path);
    onClose();
  };

  const fresh = counts && Object.values(counts).reduce((sum, n) => sum + n, 0);
  return (
    <Dialog title={m.collect_add_music()} onClose={onClose}>
      <div className="add-music">
        <div className="add-place">
          <button className="icon" aria-label={m.collect_parent_folder()} title={m.collect_parent_folder()} disabled={!here?.parent} onClick={() => void open(here!.parent!)}>
            <IconArrowUp size={18} stroke={1.75} />
          </button>
          {here && (
            <div title={here.path}>
              <strong className="cut">{nameOf(here.path)}</strong>
              {here.parent && <small className="add-path"><bdi>{here.parent}</bdi></small>}
            </div>
          )}
        </div>
        <FolderList key={here?.path} here={here} from={from} isOpening={isOpening} choice={choice} onChoose={(path, isIn) => setChoice((now) => choose(now, path, isIn))} onOpen={(path) => void open(path)} />
        {error && <p className="add-error" role="alert">{error}</p>}
        <Chosen choice={choice} counts={counts} onRemove={(path) => setChoice((now) => choose(now, path, false))} />
        <p className="dim" role="status"><Forecast choice={choice} fresh={fresh} /></p>
        <div className="row">
          <button className="go" disabled={!fresh || starting} onClick={() => void analyze()}>
            {fresh ? m.collect_analyze_count({ count: fresh }) : m.collect_analyze_new()}
          </button>
          <button onClick={onClose}>{m.app_cancel()}</button>
        </div>
      </div>
    </Dialog>
  );
}

/** How many new files each chosen folder has. Null while Musicky counts. */
function useNewIn(choice: FolderChoice) {
  const [counts, setCounts] = useState<Record<string, number> | null>({});
  useEffect(() => {
    const changed = new AbortController();
    const slow = setTimeout(() => setCounts(null), PATIENCE);
    api.countNew(choice, changed.signal).then((found) => {
      clearTimeout(slow);
      if (!changed.signal.aborted) setCounts(found);
    }, () => undefined);
    return () => {
      clearTimeout(slow);
      changed.abort();
    };
  }, [choice]);
  return counts;
}

function Forecast({ choice, fresh }: { choice: FolderChoice; fresh: number | null }) {
  const seconds = useStore((s) => s.library.secondsForTrack);
  if (!choice.folders.length) return m.collect_forecast_select();
  if (fresh === null) return m.collect_forecast_counting();
  if (!fresh) return m.server_no_new_files();
  return <>{analysisTime(fresh, seconds)} {m.collect_forecast_stop()}</>;
}

interface ListProps {
  here: FolderListing | null;
  from?: string;
  /** A different folder opens now, so the keys wait for it. */
  isOpening: boolean;
  choice: FolderChoice;
  onChoose: (path: string, isIn: boolean) => void;
  onOpen: (path: string) => void;
}

/** One line with a check box for this folder, and one for each folder inside it. The keys go from line to line. */
function FolderList({ here, from, isOpening, choice, onChoose, onOpen }: ListProps) {
  /** The files that are in no folder of the list. */
  const loose = here ? here.folders.reduce((rest, { mp3s }) => rest - mp3s, here.mp3s) : 0;
  const rows = here ? [...(here.closed ? [] : [{ ...here, name: m.collect_whole_folder() }]), ...here.folders] : [];
  /** The way back goes to the folder where the person was. The dialog starts at the first folder that is chosen already. */
  const [active, setActive] = useState(() => Math.max(0, rows.findIndex(({ path }) => (from ? path === from : path !== here?.path && markOf(choice, path) !== 'out'))));
  const list = useRef<HTMLUListElement>(null);

  const goTo = (row: number) => {
    const next = Math.max(0, Math.min(rows.length - 1, row));
    setActive(next);
    list.current?.querySelectorAll<HTMLElement>('[data-row]')[next]?.focus();
  };
  useEffect(() => {
    // Each folder has its own list, so this runs when a folder opens.
    list.current?.querySelectorAll<HTMLElement>('[data-row]')[active]?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const press = (event: KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === 'Tab') return;
    if (isOpening) return event.preventDefault();
    const isInside = here && rows[active] && rows[active].path !== here.path;
    const keys: Record<string, () => void> = {
      ArrowUp: () => goTo(active - 1),
      ArrowDown: () => goTo(active + 1),
      Home: () => goTo(0),
      End: () => goTo(rows.length - 1),
      ArrowRight: () => isInside && onOpen(rows[active].path),
      Enter: () => isInside && onOpen(rows[active].path),
      ArrowLeft: () => here?.parent && onOpen(here.parent),
      Backspace: () => here?.parent && onOpen(here.parent),
    };
    const startsWith = (after: number) => rows.findIndex(({ name, path }, i) => i > after && path !== here?.path && name.toLowerCase().startsWith(event.key.toLowerCase()));
    const next = startsWith(active);
    const found = event.key === ' ' ? -1 : next < 0 ? startsWith(-1) : next;
    const action = keys[event.key] ?? (found < 0 ? undefined : () => goTo(found));
    if (!action) return;
    event.preventDefault();
    action();
  };

  return (
    <ul ref={list} className="add-list scroll well" aria-label={m.collect_folders()} onKeyDown={press}>
      {rows.map((folder, i) => (
        <Folder
          key={folder.path}
          folder={folder}
          mark={markOf(choice, folder.path)}
          isOut={choice.without.includes(folder.path)}
          isActive={i === active}
          onFocus={() => setActive(i)}
          onChoose={(isIn) => onChoose(folder.path, isIn)}
          onOpen={folder.path === here!.path ? undefined : () => onOpen(folder.path)}
        />
      ))}
      {here && (loose > 0 || !here.folders.length) && (
        <li className="add-empty dim">{loose > 0 ? m.collect_loose_files({ count: loose }) : m.collect_no_subfolders()}</li>
      )}
      {!here && <li className="add-empty dim">{m.collect_reading_folder()}</li>}
    </ul>
  );
}

interface FolderProps {
  folder: FolderListing['folders'][number];
  mark: Mark;
  isOut: boolean;
  isActive: boolean;
  onFocus: () => void;
  onChoose: (isIn: boolean) => void;
  /** Missing for the line of the folder that is open. */
  onOpen?: () => void;
}

/** The functions do the same work in each render, so a key in a list of 500 folders draws only the lines that change. */
const isSame = (a: FolderProps, b: FolderProps) => a.folder === b.folder && a.mark === b.mark && a.isOut === b.isOut && a.isActive === b.isActive;

const Folder = memo(function Folder({ folder, mark, isOut, isActive, onFocus, onChoose, onOpen }: FolderProps) {
  const { name, closed, fresh } = folder;
  const text = (
    <>
      <span className="cut">{name}</span>
      {isOut && <small>{m.collect_excluded()}</small>}
      <small className="add-count" data-new={fresh > 0 || undefined}>{countText(folder)}</small>
    </>
  );
  return (
    <li data-mark={mark}>
      <label className="add-check">
        <input
          type="checkbox"
          data-row
          aria-label={m.collect_folder_status({ name, status: countText(folder) })}
          tabIndex={isActive ? 0 : -1}
          checked={mark === 'chosen'}
          aria-disabled={closed ? true : undefined}
          ref={(box) => {
            if (box) box.indeterminate = mark === 'partly';
          }}
          onFocus={onFocus}
          onChange={() => !closed && onChoose(mark !== 'chosen')}
        />
      </label>
      {onOpen ? (
        <button className="add-open" tabIndex={-1} aria-label={m.collect_open_folder({ name })} onClick={onOpen}>
          <IconFolder size={18} stroke={1.75} />
          {text}
          <IconChevronRight size={18} stroke={1.75} />
        </button>
      ) : (
        <button className="add-open" tabIndex={-1} aria-hidden onClick={() => onChoose(mark !== 'chosen')}>{text}</button>
      )}
    </li>
  );
}, isSame);

interface ChosenProps {
  choice: FolderChoice;
  counts: Record<string, number> | null;
  onRemove: (path: string) => void;
}

/** What the person chose. Each folder has a cross that takes it out. */
function Chosen({ choice, counts, onRemove }: ChosenProps) {
  const names = choice.folders.map(nameOf);
  return (
    <ul className="add-chosen scroll" aria-label={m.collect_selected_folders()}>
      {choice.folders.map((path, i) => {
        const name = names.indexOf(names[i]) === names.lastIndexOf(names[i]) ? names[i] : partsOf(path).slice(-2).join('/');
        const out = takenOut(choice, path).map(nameOf);
        return (
          <li key={path}>
            <button title={path} aria-label={m.collect_remove_folder({ name })} onClick={() => onRemove(path)}>
              <span className="cut">{name}</span>
              {out.length > 0 && <small className="cut">{out.length > 2 ? m.collect_without_count({ count: out.length }) : m.collect_without({ folders: listOf(out) })}</small>}
              {counts?.[path] !== undefined && <small>{m.collect_count_new({ count: counts[path] })}</small>}
              <IconX size={18} stroke={1.75} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
