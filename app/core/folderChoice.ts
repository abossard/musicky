import type { FolderChoice } from './types';

/**
 * Which folders the person chose for an analysis. A chosen folder means its files and all folders inside it. A folder inside it can be out again.
 * So for each folder, the nearest one with a decision counts.
 */
export const NO_FOLDERS: FolderChoice = { folders: [], without: [] };

/** For a folder in the list: chosen, not chosen, or a part of what is inside it is different. */
export type Mark = 'chosen' | 'partly' | 'out';

const isInside = (path: string, folder: string) => path.startsWith(folder === '/' ? '/' : `${folder}/`) && path !== folder;
const isAt = (path: string, folder: string) => path === folder || isInside(path, folder);
const nearest = (folders: string[], path: string) => folders.reduce<string | null>((near, folder) => (isAt(path, folder) && folder.length > (near?.length ?? 0) ? folder : near), null);

/** The chosen folder that brings this folder in. Null when it is not chosen, or when the person took it out. */
export function chosenBy({ folders, without }: FolderChoice, path: string): string | null {
  const chosen = nearest(folders, path);
  return chosen && chosen.length > (nearest(without, path)?.length ?? 0) ? chosen : null;
}

export function markOf(choice: FolderChoice, path: string): Mark {
  const isChosen = chosenBy(choice, path) !== null;
  const isDifferent = (isChosen ? choice.without : choice.folders).some((folder) => isInside(folder, path));
  return isDifferent ? 'partly' : isChosen ? 'chosen' : 'out';
}

/** Takes a folder in or out, with all folders inside it. */
export function choose({ folders, without }: FolderChoice, path: string, isIn: boolean): FolderChoice {
  const others = (list: string[]) => list.filter((folder) => !isAt(folder, path));
  const rest = { folders: others(folders), without: others(without) };
  if ((chosenBy(rest, path) !== null) === isIn) return rest;
  return isIn ? { ...rest, folders: [...rest.folders, path] } : { ...rest, without: [...rest.without, path] };
}

/** The folders that the person took out of this chosen folder. */
export const takenOut = (choice: FolderChoice, folder: string): string[] =>
  choice.without.filter((path) => chosenBy({ ...choice, without: choice.without.filter((other) => other !== path) }, path) === folder);
