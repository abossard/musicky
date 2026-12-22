import type { Action, GroupId, SessionState, SetItem, SoundGroup, Track, TrackId } from './types';

export const EMPTY_SESSION: SessionState = {
  scope: [],
  phases: ['starter', 'buildup', 'peak', 'release', 'feature'],
  set: [],
  tags: {},
  groups: { names: {}, moves: {}, added: [] },
  targets: { hidden: true, visible: true, cues: true, list: true },
};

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
 * It returns the same object when the action changes nothing, so undo never has a step without an effect.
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
      const at = clamp(action.at ?? state.set.length, state.set.length);
      const phase = action.phase ?? state.set[at - 1]?.phase ?? state.phases[0] ?? '';
      const fresh = [...chosen].filter((id) => !present.has(id)).map((id) => ({ id, phase }));
      return { ...state, set: [...state.set.slice(0, at), ...fresh, ...state.set.slice(at)] };
    }
    case 'remove':
      return { ...state, set: state.set.filter((s) => !isChosen(s)) };
    case 'move': {
      // `to` is the place of the first moved track among the tracks that stay.
      const rest = state.set.filter((s) => !isChosen(s));
      const to = clamp(action.to, rest.length);
      const moved = state.set.filter(isChosen).map((s) => (action.phase == null ? s : { ...s, phase: action.phase }));
      return { ...state, set: [...rest.slice(0, to), ...moved, ...rest.slice(to)] };
    }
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
    case 'tag': {
      const tags = { ...state.tags };
      for (const id of action.ids) {
        const now = tags[id] ?? action.before[id] ?? [];
        if (now.includes(action.tag) === action.on) continue;
        tags[id] = action.on ? [...now, action.tag] : now.filter((t) => t !== action.tag);
      }
      return { ...state, tags };
    }
    case 'renameGroup':
      return { ...state, groups: { ...state.groups, names: { ...state.groups.names, [action.group]: action.name } } };
    case 'mergeGroup':
      return { ...state, groups: merge(state.groups, action.from, action.into) };
    case 'splitGroup': {
      const { names, moves, added } = state.groups;
      return {
        ...state,
        groups: withoutEmpty({
          ...state.groups,
          names: { ...names, [action.into]: action.name },
          moves: { ...moves, ...Object.fromEntries(action.ids.map((id) => [id, action.into])) },
          added: [...new Set([...added, action.into])],
        }),
      };
    }
    case 'targets':
      return { ...state, targets: action.targets };
    case 'restore':
      return action.state;
  }
}

type Groups = SessionState['groups'];

/** All that went into `from` goes into `into`. */
function merge(groups: Groups, from: GroupId, into: GroupId): Groups {
  if (from === into) return groups;
  const follow = (targets: Record<string, GroupId>) => Object.fromEntries(Object.entries(targets).map(([key, to]) => [key, to === from ? into : to]));
  const merged: Record<GroupId, GroupId> = { ...follow(groups.merged ?? {}), [from]: into };
  delete merged[into]; // The group is itself again.
  return withoutEmpty({ ...groups, moves: follow(groups.moves), merged });
}

/** A group that the person made goes away with its last track. Its number can come back later with other tracks. */
function withoutEmpty(groups: Groups): Groups {
  const used = new Set([...Object.values(groups.moves), ...Object.values(groups.merged ?? {})]);
  const gone = groups.added.filter((id) => !used.has(id));
  if (!gone.length) return groups;
  const merged = Object.fromEntries(Object.entries(groups.merged ?? {}).filter(([from]) => !gone.includes(Number(from))));
  return { ...groups, added: groups.added.filter((id) => used.has(id)), merged };
}

/** "1 track", "3 tracks". Give `words` when the plural is not only an s. */
export const count = (n: number, word: string, words = `${word}s`) => `${n} ${n === 1 ? word : words}`;

/** Short words for undo, redo and the history. */
export function describe(action: Action): string {
  switch (action.type) {
    case 'scope': return action.folders.length ? `limit to ${count(action.folders.length, 'folder')}` : 'use all folders';
    case 'add': return `add ${count(action.ids.length, 'track')}`;
    case 'remove': return `remove ${count(action.ids.length, 'track')}`;
    case 'move': return `move ${count(action.ids.length, 'track')}`;
    case 'phase': return `set phase ${action.phase}`;
    case 'replaceSet': return action.set.length ? `arrange ${count(action.set.length, 'track')}` : 'clear the set';
    case 'addPhase': return `add phase ${action.name}`;
    case 'renamePhase': return `rename phase to ${action.to}`;
    case 'removePhase': return `remove phase ${action.name}`;
    case 'movePhase': return `move phase ${action.name}`;
    case 'tag': return `${action.on ? 'add' : 'remove'} tag ${action.tag}`;
    case 'renameGroup': return `rename group to ${action.name}`;
    case 'mergeGroup': return 'merge groups';
    case 'splitGroup': return 'split group';
    case 'targets': return 'change where to write';
    case 'restore': return `return to ${action.name}`;
  }
}

export interface SetDifference {
  added: TrackId[];
  removed: TrackId[];
  moved: TrackId[];
  phaseChanged: TrackId[];
}

/** What changed in the set from one state to another. A track counts as moved when its order against the others changed. */
export function compareSets(before: SetItem[], after: SetItem[]): SetDifference {
  const was = new Map(before.map((s) => [s.id, s]));
  const is = new Map(after.map((s) => [s.id, s]));
  const stayBefore = before.filter((s) => is.has(s.id)).map((s) => s.id);
  const stayAfter = after.filter((s) => was.has(s.id)).map((s) => s.id);
  const kept = longestCommonOrder(stayBefore, stayAfter);
  return {
    added: after.filter((s) => !was.has(s.id)).map((s) => s.id),
    removed: before.filter((s) => !is.has(s.id)).map((s) => s.id),
    moved: stayAfter.filter((id) => !kept.has(id)),
    phaseChanged: after.filter((s) => was.has(s.id) && was.get(s.id)!.phase !== s.phase).map((s) => s.id),
  };
}

function longestCommonOrder(a: TrackId[], b: TrackId[]): Set<TrackId> {
  const place = new Map(a.map((id, i) => [id, i]));
  const best: { length: number; previous: number }[] = [];
  let end = -1;
  b.forEach((id, i) => {
    best[i] = { length: 1, previous: -1 };
    for (let j = 0; j < i; j++) {
      if (place.get(b[j])! < place.get(id)! && best[j].length + 1 > best[i].length) best[i] = { length: best[j].length + 1, previous: j };
    }
    if (end < 0 || best[i].length > best[end].length) end = i;
  });
  const out = new Set<TrackId>();
  for (let i = end; i >= 0; i = best[i].previous) out.add(b[i]);
  return out;
}

/** The parts of two states that are different, without the set. Words that fit into "... changed". */
export function otherChanges(before: SessionState, after: SessionState): string[] {
  const tagged = Object.keys({ ...before.tags, ...after.tags }).filter((id) => !sameData(before.tags[id], after.tags[id]));
  return [
    !sameData(before.scope, after.scope) && 'the folders',
    !sameData(before.phases, after.phases) && 'the list of phases',
    tagged.length > 0 && `the tags of ${count(tagged.length, 'track')}`,
    !sameData(before.groups, after.groups) && 'the sound groups',
    !sameData(before.targets, after.targets) && 'the places to write',
  ].filter((part) => part !== false);
}

/** The library as the session shows it: with the person's own groups, names and tags. */
export function sessionTracks(tracks: Track[], state: SessionState): Track[] {
  const { moves, merged = {} } = state.groups;
  return tracks.map((t) => {
    const group = moves[t.id] ?? merged[t.group ?? NaN] ?? t.group;
    const tags = state.tags[t.id] ?? t.tags;
    return group === t.group && tags === t.tags ? t : { ...t, group, tags };
  });
}

/** The groups that have tracks, with the names of the person. A merged group has no tracks. `tracks` comes from sessionTracks. */
export function sessionGroups(groups: SoundGroup[], state: SessionState, tracks: Track[]): SoundGroup[] {
  const { names, added } = state.groups;
  const used = new Set(tracks.map((t) => t.group));
  return [...groups, ...added.map((id) => ({ id, name: '', words: [] }))]
    .filter((g) => used.has(g.id))
    .map((g) => ({ ...g, name: names[g.id] ?? g.name }));
}

export const inScope = (track: Track, state: SessionState) => !state.scope.length || state.scope.includes(track.folder);
