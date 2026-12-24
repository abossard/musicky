/** The words of Musicky. Every part of the app uses these types. See docs/glossary.md. */
import type { GridEdit, TrackEdit } from './edits';
import type { RunState } from './exportRun';
import type { Link, LinkId } from './graph';
import type { Said } from './said';

export type TrackId = string;

export const LABELS = ['intro', 'buildup', 'drop', 'breakdown', 'outro'] as const;
export type Label = (typeof LABELS)[number];
/** The same colours on the screen and on the cues in VirtualDJ. */
export const COLOR: Record<Label, string> = { intro: '#c98500', buildup: '#d95926', drop: '#3987e5', breakdown: '#199e70', outro: '#d55181' };

export const LANES = ['loud', 'kick', 'bass', 'hihat', 'vocal', 'instruments'] as const;
export type Lane = (typeof LANES)[number];

/** One part of a track. Bars count from 0. `end` is the first bar after the section. */
export interface Section {
  label: Label;
  start: number;
  end: number;
  /** 1 to 10, against the loudest section of the track. */
  energy: number;
  /** Percent. How sure the analysis is that the section starts on this exact bar. */
  confidence: number | null;
  /** The start is a convention (8 bars before the drop), not a measured bar. */
  nominal: boolean;
  /** The source whose correction decided this section, such as "musicky". Missing: the analysis. */
  by?: string;
}

/** The steady beat of a track, in seconds. */
export interface Grid {
  bpm: number;
  period: number;
  firstDownbeat: number;
  confidence: number | null;
  /** The source that decided it. Missing: the analysis. */
  by?: string;
}

/** What the MP3 tag says about the release of a song. A field is missing when the tag does not have it. */
export interface Release {
  album?: string;
  label?: string;
  year?: number;
  remixer?: string;
  /** The world-wide number of this recording. */
  isrc?: string;
}

/** Real artwork from the internet, for a file that has only the logo of a shop or no picture. The file does not change. */
export interface Artwork {
  /** `Track.cover` is this version while the artwork shows. */
  version: string;
  /** The picture in the file. Missing when there is none. */
  file?: string;
  /** Who gives the artwork, and the page about the song there. */
  source: string;
  link: string;
  /** The same recording, or a different version of the same song. */
  same: 'recording' | 'song';
}

/** What the internet knows about an artist. */
export interface ArtistInfo {
  picture: { version: string; source: string; link: string } | null;
  text: { about: string; text: string; since: { year: number; born: boolean } | null; source: string; link: string } | null;
  /** False: a service did not answer now, or the person did not permit it. */
  complete: boolean;
}

/** May Musicky ask other computers for pictures and texts? */
export interface OnlineState {
  /** Null: the person did not answer yet. */
  allowed: boolean | null;
  /** The number of songs that still wait for their artwork. */
  open: number;
}

/** What the browser knows about each track at all times. Keep it small: there can be 10,000. */
export interface Track {
  id: TrackId;
  file: string;
  folder: string;
  artist: string;
  title: string;
  /** Camelot notation, such as 8A. */
  key: string | null;
  /** 1 to 10, from the MP3 tag. */
  energy: number | null;
  /** Measured: the mean level over all pitches in the loudest third of the bars, in dB. Tracks with one more step of energy have about 3 dB more. */
  power?: number;
  duration: number;
  /** The audio of the file without its tags, as one number. Missing when Musicky cannot read it: the file is away or only in the cloud. */
  sound?: string;
  grid: Grid;
  bars: number;
  sections: Section[];
  /** Loudness of each bar as one digit, 0 to 9. */
  loud: string;
  /** Mean level of the vocal stem, 0 to 1. Missing when the stems are not measured. */
  vocals?: number;
  /** The voice in each bar as one digit, 0 to 9. Missing when the stems are not measured. */
  vocal?: string;
  /** The same for the other stems. The small pictures need them. */
  instruments?: string;
  bass?: string;
  kick?: string;
  /** Position on the sound map, 0 to 1. Null until the map has the track. */
  x: number | null;
  y: number | null;
  tags: string[];
  /** From the MP3 tag, such as "Tech House". Missing when the tag has none. */
  genres?: string[];
  /** Missing when the tag says nothing about it. */
  release?: Release;
  /** Changes with the picture. Missing when there is no picture. */
  cover?: string;
  /** Missing when only the file has a picture. */
  artwork?: Artwork;
  cues: number;
  inVirtualDj: boolean;
  /** The beat grid in VirtualDJ. Missing when VirtualDJ has none. */
  virtualDjGrid?: Omit<Grid, 'confidence'>;
  /** What the person corrected in other programs, by the name of the program. Missing when there is nothing. */
  others?: Record<string, TrackEdit>;
  /** What the person wrote about the song in VirtualDJ. Missing when there is nothing. Words are offers, stars and plays are facts. */
  virtualDj?: { words: string[]; stars?: number; plays?: number };
  answers: number;
  /** Changes with the curves of the stems. Missing when Musicky has none yet. */
  wave?: string;
  /** The Candidates that analysed the track. */
  sources: string[];
  /** The file is not at its known place. */
  missing: boolean;
  /** An older version made the analysis, and it has errors. A new analysis repairs them. */
  old?: boolean;
}

export interface TrackDetail {
  id: TrackId;
  path: string;
  /** Level of each stem for each bar, one digit per bar, 0 to 9. */
  lanes: Record<Lane, string>;
  events: { kind: string; bar: number; time: number; confidence: number | null }[];
  virtualDjCues: { name: string; time: number; number: number | null }[];
  hiddenTag: HiddenTag | null;
}

export interface Coverage {
  tracks: number;
  missing: number;
  candidates: Record<string, number>;
  withKey: number;
  withEnergy: number;
  inVirtualDj: number;
  withAnswers: number;
  /** Tracks with fine curves of the stems. */
  withWave: number;
}

export interface Library {
  tracks: Track[];
  coverage: Coverage;
  /** How long the last analysis on this computer needed for one track. Null when there was none yet. */
  secondsForTrack: number | null;
  /** Changes when the library changes. */
  version: string;
}

/** The analysis and the decisions of the person that travel inside the MP3 file. */
export interface HiddenTag {
  /** The version of the form. Musicky also reads the older one. */
  musicky: 3;
  id: TrackId;
  analyzer: string | null;
  written: string;
  /** `Track.sound` of the file that the tag was written for. A file with a different sound is a different track. Missing in an older tag. */
  sound?: string;
  /** Who decided the beat grid and the sections. */
  from: { grid: 'analysis' | GridEdit['source']; sections: 'analysis' | 'person' };
  grid: Grid;
  key: string | null;
  energy: number | null;
  sections: Section[];
  events: { kind: string; bar: number; time: number }[];
  bars: { energy: number[]; ramp: number[] };
  phase: string | null;
  tags: string[];
  /** The songs that this one goes well into. */
  links: Omit<Link, 'from'>[];
}

export interface SetItem {
  id: TrackId;
  phase: string;
  /** The song is in the set but not on the route. The route is all other songs, in the order of the set. */
  aside?: true;
}

export interface ExportTargets {
  hidden: boolean;
  visible: boolean;
  cues: boolean;
  list: boolean;
  /** The beat grids that the person changed go to VirtualDJ. Missing in older sessions: off. */
  grids?: boolean;
  /** The changed tags of the songs that are not in the set go into their files. Missing: on. */
  outside?: boolean;
}

/** What the person wants from the route. */
export interface Wish {
  minutes: number;
  /** Energy goals, 1 to 10, at equal distances from the start to the end of the route. At least two. */
  energy: number[];
}

/** The work of the person in one session. Plain data: each change makes a new state. */
export interface SessionState {
  /** Folders in the session. Empty means all. */
  scope: string[];
  phases: string[];
  set: SetItem[];
  targets: ExportTargets;
  wish: Wish;
}

export const ALL_SONGS = 'all';

/** A row of the pad: tags that answer one question, such as "Voice". Each place has a fixed key. */
export interface PadRow {
  /** Text of the person, or the name that the row has at the start. */
  name: Said | string;
  /** `PAD_PLACES` places. Null: this place is empty. */
  words: (string | null)[];
}
export const PAD_PLACES = 5;

/** What the person knows about the songs. One layer for all sessions, on top of the source. */
export interface Person {
  edits: Record<TrackId, TrackEdit>;
  links: Record<LinkId, Link>;
  /** Tags that replace the tags of the library for a track. */
  tags: Record<TrackId, string[]>;
  /** The tracks that show the picture of the file, although there is real artwork. */
  covers: Record<TrackId, 'file'>;
  /** The order of the sources, the first one counts most: for one track, and under `ALL_SONGS` for all others. */
  orders: Record<TrackId | typeof ALL_SONGS, string[]>;
  /** Links from files that wait for an answer. */
  offers: Record<LinkId, Link>;
  /** The rows of the pad that the person changed, by their place from 0. `padOf` in tags.ts gives all rows. */
  pad: Record<string, PadRow>;
  /** For each track, the words of VirtualDJ that the person kept or refused, in small letters. They are no offer any more. */
  answered: Record<TrackId, string[]>;
}

/** New values for some entries of the layer. Null takes an entry away, so the original is back. */
export interface PersonPatch {
  edits?: Record<TrackId, TrackEdit | null>;
  links?: Record<LinkId, Link | null>;
  tags?: Record<TrackId, string[] | null>;
  covers?: Record<TrackId, 'file' | null>;
  orders?: Record<string, string[] | null>;
  offers?: Record<LinkId, Link | null>;
  pad?: Record<string, PadRow | null>;
  answered?: Record<TrackId, string[] | null>;
}

/** The layer as the server keeps it. The version rises with each change. */
export interface PersonLayer {
  version: number;
  person: Person;
}

/** Each action is one step with undo, also when it changes the layer of the person. `name` says what all the parts do together, for undo. */
export type Action = OneAction | { type: 'together'; name: Said; actions: OneAction[] };

export type OneAction =
  | { type: 'scope'; folders: string[] }
  /** `at` is a place on the route. With `aside`, the songs come into the set but not on the route. */
  | { type: 'add'; ids: TrackId[]; at?: number; phase?: string; aside?: boolean }
  | { type: 'remove'; ids: TrackId[] }
  /** The songs go to this place on the route. Without a phase, they stay in their phase. With `aside`, they are near this place, but not on the route. */
  | { type: 'move'; ids: TrackId[]; to: number; phase?: string; aside?: boolean }
  | { type: 'phase'; ids: TrackId[]; phase: string }
  | { type: 'replaceSet'; set: SetItem[] }
  /** These songs, in this order, are the route. A new song comes into the set, and all other songs of the set go aside. */
  | { type: 'route'; ids: TrackId[] }
  | { type: 'aside'; ids: TrackId[]; aside: boolean }
  | { type: 'wish'; wish: Wish }
  | { type: 'addPhase'; name: string; at?: number }
  | { type: 'renamePhase'; from: string; to: string }
  | { type: 'removePhase'; name: string }
  | { type: 'movePhase'; name: string; to: number }
  | { type: 'targets'; targets: ExportTargets }
  | { type: 'restore'; state: SessionState; name: string }
  | PersonAction;

/** These actions change the layer of the person, so all sessions see the result. */
export type PersonAction =
  /** The full edit of each track. Null brings the original back. */
  | { type: 'edit'; edits: Record<TrackId, TrackEdit | null> }
  /** Makes the link, or replaces the link between the same songs. */
  | { type: 'link'; link: Link }
  | { type: 'unlink'; from: TrackId; to: TrackId }
  /** `before` holds the tags that the person sees now. */
  | { type: 'tag'; ids: TrackId[]; tag: string; on: boolean; before: Record<TrackId, string[]> }
  /** The tags of the library are back. */
  | { type: 'resetTags'; ids: TrackId[] }
  /** Which picture shows: the one in the file, or the real artwork. */
  | { type: 'cover'; ids: TrackId[]; from: 'file' | 'artwork' }
  /** Which source of the beat grid and the sections counts most, for tracks or for ALL_SONGS. Null: as at the start. */
  | { type: 'order'; orders: Record<string, string[] | null> }
  /** Takes the offers away. With `link`, they become links. */
  /** A row of the pad has a new name or new words. */
  | { type: 'padRow'; row: number; to: PadRow }
  /** The person kept or refused this word of VirtualDJ for these tracks. */
  | { type: 'answerWord'; ids: TrackId[]; word: string }
  /** Links from files: they become links of the person, or they go away. */
  | { type: 'answerOffers'; ids: LinkId[]; link: boolean };

export interface SessionInfo {
  id: number;
  name: string;
  tracks: number;
  updated: string;
}

export interface Snapshot {
  id: number;
  name: string;
  created: string;
  state: SessionState;
}

/** A session as the server keeps it. `step` moves with undo and redo. */
export interface Session extends SessionInfo {
  state: SessionState;
  step: number;
  undo: Said | string | null;
  redo: Said | string | null;
  snapshots: Snapshot[];
}

/** The answer to an action, undo and redo. */
export interface Changed {
  session: Session;
  /** What changed in the layer of the person, or null. */
  person: PersonNews | null;
  /** Undo and redo: what they left as it is, because it changed later. Null: nothing. */
  stays: Said | string | null;
}

/** The entries that made this version from the version before. Null: ask for the layer when you have a different version. */
export interface PersonNews {
  version: number;
  patch: PersonPatch | null;
}

/** One planned write to one track. The person sees this before anything is written. */
export interface TrackChange {
  id: TrackId;
  file: string;
  /** The song is not on the route, so it goes to the second list. */
  aside?: true;
  /** Plain words for each change, such as "3 sections edited by you". A plain text is the hashtags. */
  mp3: (Said | string)[];
  virtualDj: Said[];
  /** Why a beat grid of the person does not go to VirtualDJ. */
  gridStays?: Said;
  /** Reason that the track cannot be written, or null. */
  blocked: Said | string | null;
  upToDate: boolean;
}

export interface ExportPlan {
  changes: TrackChange[];
  /** The songs that are not in the set and have changed tags. Only their comment and hidden tag change. */
  outside: TrackChange[];
  /** Name of the list with the route in VirtualDJ. */
  list: string;
  /** Name of the second list, with the songs that are aside. Null when there are none. */
  more: string | null;
  /** Absent: there is no collection of VirtualDJ on this computer, so only the MP3 files change. */
  virtualDj: 'closed' | 'open' | 'absent';
}

/** Stands in `failed` for the files of VirtualDJ, which belong to no track. */
export const VIRTUALDJ = 'VirtualDJ';

/** An export that started. `exportRun.ts` has the steps of its life. */
export interface ExportRun {
  id: number;
  at: string;
  list: string;
  more: string | null;
  state: RunState;
  /** The last write goes back first. */
  canUndo: boolean;
}

/** A question about one Claim of the analysis. */
export interface Probe {
  id: string;
  track: TrackId;
  title: string;
  /** A plain text is a question that Musicky does not know. */
  prompt: Said | string;
  question: 'yesno' | 'ab' | 'label' | 'locate';
  kind: string;
  bar: number | null;
  confidence: number | null;
  options: { value: string; label: Said | string }[];
  /** The person can name a bar: the answer is "bar:<n>". */
  tap: boolean;
  /** `clickShift`: only for questions about the beat grid. The strong click is this number of beats after bar 1. */
  plays: { id: string; start: number; end: number; mark: number | null; clickShift?: number }[];
  answer: string | null;
}

export interface Round {
  number: number;
  probes: Probe[];
}

export interface Accuracy {
  answers: number;
  tracks: number;
  bands: { band: string; answers: number; exact: number | null }[];
  coverage: number | null;
  target: { sureExact: number; coverage: number; met: boolean };
  reviewer: { repeats: number; same: number | null };
  rounds: { round: number; answered: number; total: number; exact: Record<string, number | null> }[];
}

export type JobName = 'analyze' | 'repair' | 'waves' | 'map' | 'dropdetector' | 'allin1' | 'tune' | 'round';

/** What a job works on: `analyze` needs folders, `repair` needs tracks, and all others take the full library. */
export interface JobWork extends Partial<FolderChoice> {
  tracks?: TrackId[];
}

export interface JobStatus {
  /** Null when no job ran since the start. */
  job: JobName | null;
  running: boolean;
  /** 0 to 1, or null when the job cannot tell. */
  progress: number | null;
  /** A plain text is empty, or it comes from a program. */
  message: Said | string;
  failed: boolean;
  log: (Said | string)[];
}

/** The folders that the person chose, and the ones inside them that are out again. `folderChoice.ts` has the rule. */
export interface FolderChoice {
  folders: string[];
  without: string[];
}

/** The MP3 files in a folder and in all folders inside it. */
export interface FolderCount {
  path: string;
  mp3s: number;
  /** The files that Musicky does not know yet. */
  fresh: number;
  /** False when there was no time to look into all folders. Then there can be more files. */
  all: boolean;
  /** The person cannot choose this folder: Musicky has no permission to read it, or it belongs to the programs. */
  closed?: 'permission' | 'programs';
}

/** One folder on the disk, for the choice of the music. */
export interface FolderListing extends FolderCount {
  parent: string | null;
  folders: (FolderCount & { name: string })[];
}

/** MP3 files beside the known tracks that Musicky does not know yet. */
export interface NewFiles {
  files: number;
  folders: { name: string; path: string; files: number }[];
}

/** The server sends these over /api/events when something changes. */
export type ServerEvent =
  | { type: 'library'; version: string }
  | { type: 'job'; job: JobStatus }
  | { type: 'session'; id: number; step: number }
  | ({ type: 'person' } & PersonNews)
  | ({ type: 'online' } & OnlineState)
  /** The fine curves of this track are ready. */
  /** The full waveform of a track is ready, or there is a problem. */
  | { type: 'wave'; id: TrackId; problem?: Said | string };
