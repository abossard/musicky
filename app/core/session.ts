import { phaseAt } from './draft';
import { said, type Said } from './said';
import type { Action, SessionState, SetItem, Track, TrackId } from './types';

export const EMPTY_SESSION: SessionState = {
  scope: [],
  phases: ['starter', 'buildup', 'peak', 'release', 'feature'],
  set: [],
  targets: { hidden: true, visible: true, cues: true, list: true },
  wish: { minutes: 60, energy: [4, 6, 8.5, 7, 6] },
};

/** The songs that play, in order. The other songs of the set are aside. */
export const routeOf = (set: SetItem[]) => set.filter((s) => !s.aside);

const moveItem = <T>(items: T[], from: number, to: number): T[] => {
  const rest = items.filter((_, i) => i !== from);
  return [...rest.slice(0, to), items[from], ...rest.slice(to)];
};

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

/** The set follows the order of the phases. In a phase, the tracks keep their order. */
function inPhaseOrder(state: SessionState): SessionState {
  const place = (item: SetItem) => state.phases.indexOf(item.phase);
  const sorted = state.set.every((item, i) => i === 0 || place(state.set[i - 1]) <= place(item));
  return sorted ? state : { ...state, set: state.set.toSorted((a, b) => place(a) - place(b)) };
}

/**
 * The one place where a session changes. The browser and the server both use it, so they always agree.
 * It returns the same object when the action changes nothing in the session. `applyToPerson` does the same for the layer of the person.
 */
export function apply(state: SessionState, action: Action): SessionState {
  const next = inPhaseOrder(change(state, action));
  return sameData(state, next) ? state : next;
}

export const sameData = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

function change(state: SessionState, action: Action): SessionState {
  const chosen = new Set('ids' in action ? action.ids : []);
  const isChosen = (item: SetItem) => chosen.has(item.id);
  switch (action.type) {
    case 'scope':
      return { ...state, scope: action.folders };
    case 'add': {
      const present = new Set(state.set.map((s) => s.id));
      const at = placeInSet(state.set, action.at);
      const phase = action.phase ?? state.set[at - 1]?.phase ?? state.phases[0] ?? '';
      const fresh = [...chosen].filter((id) => !present.has(id)).map((id): SetItem => ({ id, phase, ...(action.aside && { aside: true }) }));
      return { ...state, set: [...state.set.slice(0, at), ...fresh, ...state.set.slice(at)] };
    }
    case 'remove':
      return { ...state, set: state.set.filter((s) => !isChosen(s)) };
    case 'move': {
      // `to` is the place of the first moved song among the songs that stay on the route.
      const rest = state.set.filter((s) => !isChosen(s));
      const to = placeInSet(rest, action.to);
      const moved = state.set.filter(isChosen).map((s): SetItem => ({ id: s.id, phase: action.phase ?? s.phase, ...(action.aside && { aside: true }) }));
      const set = [...rest.slice(0, to), ...moved, ...rest.slice(to)];
      // Next to a song that is aside, one place on the route is two places in the set.
      return !action.aside && sameData(routeOf(set), routeOf(state.set)) ? state : { ...state, set };
    }
    case 'route':
      return { ...state, set: withRoute(state, [...chosen]) };
    case 'aside':
      return { ...state, set: state.set.map((s) => (isChosen(s) ? { id: s.id, phase: s.phase, ...(action.aside && { aside: true }) } : s)) };
    case 'wish':
      return { ...state, wish: action.wish };
    case 'phase':
      return { ...state, set: state.set.map((s) => (isChosen(s) ? { ...s, phase: action.phase } : s)) };
    case 'replaceSet':
      return { ...state, set: action.set };
    case 'addPhase': {
      if (state.phases.includes(action.name)) return state;
      const at = clamp(action.at ?? state.phases.length, state.phases.length);
      return { ...state, phases: [...state.phases.slice(0, at), action.name, ...state.phases.slice(at)] };
    }
    case 'renamePhase':
      if (state.phases.includes(action.to)) return state;
      return {
        ...state,
        phases: state.phases.map((p) => (p === action.from ? action.to : p)),
        set: state.set.map((s) => (s.phase === action.from ? { ...s, phase: action.to } : s)),
      };
    case 'removePhase': {
      const phases = state.phases.filter((p) => p !== action.name);
      if (!phases.length || phases.length === state.phases.length) return state;
      const near = phases[Math.max(0, state.phases.indexOf(action.name) - 1)];
      return { ...state, phases, set: state.set.map((s) => (s.phase === action.name ? { ...s, phase: near } : s)) };
    }
    case 'movePhase': {
      const from = state.phases.indexOf(action.name);
      return from < 0 ? state : { ...state, phases: moveItem(state.phases, from, clamp(action.to, state.phases.length - 1)) };
    }
    case 'targets':
      return { ...state, targets: action.targets };
    case 'restore':
      return action.state;
    case 'together':
      return action.actions.reduce(apply, state);
    default:
      return state;
  }
}

/** The place in the set of a place on the route: before the song that is there now. Behind the end, it is the end of the set. */
function placeInSet(set: SetItem[], at = Infinity): number {
  const next = routeOf(set)[Math.max(0, at)];
  return next ? set.indexOf(next) : set.length;
}

/** The set with a new route. A song that goes aside stays behind the song that was before it, so it finds its place again. */
function withRoute({ set, phases }: SessionState, ids: TrackId[]): SetItem[] {
  const phase = routePhases(ids, new Map(set.map((s) => [s.id, phases.indexOf(s.phase)])), phases);
  const route = new Set(ids);
  const behind = new Map<TrackId | null, SetItem[]>([[null, []], ...ids.map((id): [TrackId, SetItem[]] => [id, []])]);
  let leader: TrackId | null = null;
  for (const item of set) {
    if (route.has(item.id)) leader = item.id;
    else behind.get(leader)!.push({ ...item, aside: true });
  }
  return [...behind.get(null)!, ...ids.flatMap((id, i) => [{ id, phase: phase[i] }, ...behind.get(id)!])];
}

/**
 * The phases go forward on a route. As many songs as possible keep their phase. Each other song takes the phase of the song before it,
 * or of the song after it at the start. When most songs are new, the phases get equal parts of the route.
 */
function routePhases(ids: TrackId[], known: Map<TrackId, number>, phases: string[]): string[] {
  const old = ids.filter((id) => known.has(id));
  if (old.length * 2 < ids.length) return ids.map((_, i) => phaseAt(phases, i, ids.length));
  const kept = longestRise(old, (id) => known.get(id)!);
  let phase = known.get(ids.find((id) => kept.has(id)) ?? '') ?? 0;
  return ids.map((id) => {
    if (kept.has(id)) phase = known.get(id)!;
    return phases[phase];
  });
}

/** Short words for undo, redo and the history. */
export function describe(action: Action): Said {
  switch (action.type) {
    case 'scope': return action.folders.length ? said('core_step_limit_folders', { count: action.folders.length }) : said('core_step_all_folders');
    case 'add': return said('core_step_add_tracks', { count: action.ids.length });
    case 'remove': return said('core_step_remove_tracks', { count: action.ids.length });
    case 'move': return said('core_step_move_tracks', { count: action.ids.length });
    case 'phase': return said('core_step_set_phase', { phase: action.phase });
    case 'replaceSet': return action.set.length ? said('core_step_arrange_tracks', { count: action.set.length }) : said('core_step_clear_set');
    case 'route': return said('core_step_order_tracks', { count: action.ids.length });
    case 'aside': return action.aside ? said('core_step_to_crate', { count: action.ids.length }) : said('core_step_from_crate', { count: action.ids.length });
    case 'wish': return said('core_step_wish');
    case 'addPhase': return said('core_step_add_phase', { name: action.name });
    case 'renamePhase': return said('core_step_rename_phase', { name: action.to });
    case 'removePhase': return said('core_step_remove_phase', { name: action.name });
    case 'movePhase': return said('core_step_move_phase', { name: action.name });
    case 'edit': {
      const edits = Object.values(action.edits);
      return edits.some(Boolean) ? said('core_step_edit_tracks', { count: edits.length }) : said('core_step_restore_tracks', { count: edits.length });
    }
    case 'link': return said('core_step_link');
    case 'unlink': return said('core_step_unlink');
    case 'cover': return action.from === 'file' ? said('core_step_file_artwork') : said('core_step_online_artwork');
    case 'order': return said('core_step_priority');
    case 'resetTags': return said('core_step_reset_tags', { count: action.ids.length });
    case 'tag': return action.on ? said('core_step_add_tag', { tag: action.tag }) : said('core_step_remove_tag', { tag: action.tag });
    case 'padRow': return said('core_step_tag_row', { name: action.to.name });
    case 'answerWord': return said('core_step_answer_word', { word: action.word });
    case 'answerOffers': return action.link ? said('core_step_add_file_links', { count: action.ids.length }) : said('core_step_reject_file_links', { count: action.ids.length });
    case 'targets': return said('core_step_targets');
    case 'restore': return said('core_step_restore_snapshot', { name: action.name });
    case 'together': return action.name;
  }
}

export interface SetDifference {
  added: TrackId[];
  removed: TrackId[];
  moved: TrackId[];
  phaseChanged: TrackId[];
  /** On the route before and aside now, or the other way. */
  asideChanged: TrackId[];
}

/** What changed in the set from one state to another. A track counts as moved when its order against the others changed. */
export function compareSets(before: SetItem[], after: SetItem[]): SetDifference {
  const was = new Map(before.map((s) => [s.id, s]));
  const is = new Map(after.map((s) => [s.id, s]));
  const stayBefore = before.filter((s) => is.has(s.id)).map((s) => s.id);
  const stayAfter = after.filter((s) => was.has(s.id)).map((s) => s.id);
  const place = new Map(stayBefore.map((id, i) => [id, i]));
  const kept = longestRise(stayAfter, (id) => place.get(id)!);
  return {
    added: after.filter((s) => !was.has(s.id)).map((s) => s.id),
    removed: before.filter((s) => !is.has(s.id)).map((s) => s.id),
    moved: stayAfter.filter((id) => !kept.has(id)),
    phaseChanged: after.filter((s) => was.has(s.id) && was.get(s.id)!.phase !== s.phase).map((s) => s.id),
    asideChanged: after.filter((s) => was.has(s.id) && was.get(s.id)!.aside !== s.aside).map((s) => s.id),
  };
}

/** The largest number of items that already stand in order: the value never goes down from one to the next. */
function longestRise<T>(items: T[], valueOf: (item: T) => number): Set<T> {
  const best: { length: number; previous: number }[] = [];
  let end = -1;
  items.forEach((item, i) => {
    best[i] = { length: 1, previous: -1 };
    for (let j = 0; j < i; j++) {
      if (valueOf(items[j]) <= valueOf(item) && best[j].length + 1 > best[i].length) best[i] = { length: best[j].length + 1, previous: j };
    }
    if (end < 0 || best[i].length > best[end].length) end = i;
  });
  const out = new Set<T>();
  for (let i = end; i >= 0; i = best[i].previous) out.add(items[i]);
  return out;
}

/** The parts of two states that are different, without the set. */
export function otherChanges(before: SessionState, after: SessionState): Said[] {
  return [
    !sameData(before.scope, after.scope) && said('core_changed_folders'),
    !sameData(before.phases, after.phases) && said('core_changed_phases'),
    !sameData(before.targets, after.targets) && said('core_changed_targets'),
    !sameData(before.wish, after.wish) && said('core_changed_wish'),
  ].filter((part) => part !== false);
}

export const inScope = (track: Track, { scope }: Pick<SessionState, 'scope'>) => !scope.length || scope.includes(track.folder);
