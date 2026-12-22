/** What Musicky reads from the VirtualDJ collection for one file. */
export interface VirtualDjSong {
  path: string;
  key: string | null;
  cues: { name: string; time: number; number: number | null }[];
}

/** The songs of database.xml, by real path (links resolved). An empty map when VirtualDJ is not on this computer. */
export function readCollection(_dir: string): Map<string, VirtualDjSong> {
  throw new Error('not built yet');
}

/** Is the VirtualDJ app open? It writes its database when it closes, so Musicky must not write while it is open. */
export function isVirtualDjOpen(): Promise<boolean> {
  throw new Error('not built yet');
}
