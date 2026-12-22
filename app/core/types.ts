/** The words of Musicky. Every part of the app uses these types. See docs/glossary.md. */

export type TrackId = string;
export type GroupId = number;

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
}

/** The steady beat of a track, in seconds. */
export interface Grid {
  bpm: number;
  period: number;
  firstDownbeat: number;
  confidence: number | null;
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
  duration: number;
  grid: Grid;
  bars: number;
  sections: Section[];
  /** Loudness of each bar as one digit, 0 to 9. */
  loud: string;
  /** Mean level of the vocal stem, 0 to 1. Missing when the stems are not measured. */
  vocals?: number;
  /** Position on the sound map, 0 to 1. Null until the map has the track. */
  x: number | null;
  y: number | null;
  group: GroupId | null;
  tags: string[];
  /** From the MP3 tag, such as "Tech House". Missing when the tag has none. */
  genres?: string[];
  /** Changes with the picture. Missing when the file has no picture. */
  cover?: string;
  cues: number;
  inVirtualDj: boolean;
  answers: number;
  /** The Candidates that analysed the track. */
  sources: string[];
  /** The file is not at its known place. */
  missing: boolean;
}

export interface TrackDetail {
  id: TrackId;
  path: string;
  /** Level of each stem for each bar, one digit per bar, 0 to 9. */
  lanes: Record<Lane, string>;
  /** Peaks of the waveform, 0 to 255, base64. */
  peaks: string;
  peakRate: number;
  events: { kind: string; bar: number; time: number; confidence: number | null }[];
  virtualDjCues: { name: string; time: number; number: number | null }[];
  hiddenTag: HiddenTag | null;
}

export interface SoundGroup {
  id: GroupId;
  name: string;
  /** The measured differences that gave the name, strongest first. */
  words: string[];
}

export interface Coverage {
  tracks: number;
  missing: number;
  candidates: Record<string, number>;
  withKey: number;
  withEnergy: number;
  inVirtualDj: number;
  withAnswers: number;
}

export interface Library {
  tracks: Track[];
  groups: SoundGroup[];
  coverage: Coverage;
  /** Changes when the library changes. */
  version: string;
}

/** The analysis that travels inside the MP3 file. */
export interface HiddenTag {
  musicky: 1;
  id: TrackId;
  analyzer: string | null;
  written: string;
  grid: Grid;
  key: string | null;
  energy: number | null;
  sections: Section[];
  events: { kind: string; bar: number; time: number }[];
  bars: { energy: number[]; ramp: number[] };
  phase: string | null;
  group: string | null;
  tags: string[];
}

export interface SetItem {
  id: TrackId;
  phase: string;
}

export interface ExportTargets {
  hidden: boolean;
  visible: boolean;
  cues: boolean;
  list: boolean;
}

/** All the work of the person. Plain data: each change makes a new state. */
export interface SessionState {
  /** Folders in the session. Empty means all. */
  scope: string[];
  phases: string[];
  set: SetItem[];
  /** Tags that replace the tags of the library for a track. */
  tags: Record<TrackId, string[]>;
  /**
   * Changes to the sound groups. `added` holds groups made by a split. `moves` holds single tracks.
   * `merged` says which group a whole group went into, so music that comes later goes there too.
   */
  groups: { names: Record<GroupId, string>; moves: Record<TrackId, GroupId>; added: GroupId[]; merged?: Record<GroupId, GroupId> };
  targets: ExportTargets;
}

export type Action =
  | { type: 'scope'; folders: string[] }
  | { type: 'add'; ids: TrackId[]; at?: number; phase?: string }
  | { type: 'remove'; ids: TrackId[] }
  /** Without a phase, the tracks stay in their phase. */
  | { type: 'move'; ids: TrackId[]; to: number; phase?: string }
  | { type: 'phase'; ids: TrackId[]; phase: string }
  | { type: 'replaceSet'; set: SetItem[] }
  | { type: 'addPhase'; name: string; at?: number }
  | { type: 'renamePhase'; from: string; to: string }
  | { type: 'removePhase'; name: string }
  | { type: 'movePhase'; name: string; to: number }
  | { type: 'tag'; ids: TrackId[]; tag: string; on: boolean; before: Record<TrackId, string[]> }
  | { type: 'renameGroup'; group: GroupId; name: string }
  | { type: 'mergeGroup'; from: GroupId; into: GroupId }
  | { type: 'splitGroup'; into: GroupId; ids: TrackId[]; name: string }
  | { type: 'targets'; targets: ExportTargets }
  | { type: 'restore'; state: SessionState; name: string };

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
  undo: string | null;
  redo: string | null;
  snapshots: Snapshot[];
}

/** One planned write to one track. The person sees this before anything is written. */
export interface TrackChange {
  id: TrackId;
  file: string;
  /** Plain words for each change, such as "4 section cues added". */
  mp3: string[];
  virtualDj: string[];
  /** Reason that the track cannot be written, or null. */
  blocked: string | null;
  upToDate: boolean;
}

export interface ExportPlan {
  changes: TrackChange[];
  /** Name of the list in VirtualDJ. */
  list: string;
  virtualDjOpen: boolean;
}

/** Stands in `failed` for the files of VirtualDJ, which belong to no track. */
export const VIRTUALDJ = 'VirtualDJ';

export interface ExportRun {
  id: number;
  at: string;
  list: string;
  written: number;
  /** After an undo: the files that stay as they are. The id can be VIRTUALDJ. */
  failed: { id: TrackId; reason: string }[];
  /** Musicky or the computer stopped during the write, so `written` and `failed` are not known. */
  stopped: boolean;
  undone: boolean;
  /** The last write goes back first. An undo can run again for the files that did not go back. */
  canUndo: boolean;
}

/** A question about one Claim of the analysis. */
export interface Probe {
  id: string;
  track: TrackId;
  title: string;
  prompt: string;
  question: 'yesno' | 'ab' | 'label' | 'locate';
  kind: string;
  bar: number | null;
  confidence: number | null;
  options: { value: string; label: string }[];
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

export type JobName = 'analyze' | 'map' | 'dropdetector' | 'allin1' | 'tune' | 'round';

export interface JobStatus {
  /** Null when no job ran since the start. */
  job: JobName | null;
  running: boolean;
  /** 0 to 1, or null when the job cannot tell. */
  progress: number | null;
  message: string;
  failed: boolean;
  log: string[];
}

/** One folder on the disk, for the choice of a music folder. */
export interface FolderListing {
  path: string;
  parent: string | null;
  mp3s: number;
  folders: { name: string; path: string; mp3s: number }[];
}

/** MP3 files beside the known tracks that Musicky does not know yet. */
export interface NewFiles {
  files: number;
  folders: { name: string; path: string; files: number }[];
}

/** The server sends these over /api/events when something changes. */
export type ServerEvent = { type: 'library'; version: string } | { type: 'job'; job: JobStatus } | { type: 'session'; id: number; step: number };
