import type { HiddenTag } from '../core/types';

/** What Musicky reads from the tag of an MP3 file. */
export interface Mp3Info {
  artist: string | null;
  title: string | null;
  /** Camelot notation. */
  key: string | null;
  energy: number | null;
  /** Hashtags in the comment, without the "#". */
  tags: string[];
  hidden: HiddenTag | null;
}

export interface Mp3Change {
  /** The analysis for the hidden frame. Undefined leaves the frame as it is. */
  hidden?: HiddenTag;
  /** Hashtags for the comment. All other words of the comment stay. Undefined leaves the comment as it is. */
  tags?: string[];
}

export function readMp3Info(_path: string): Promise<Mp3Info> {
  throw new Error('not built yet');
}

export function readCover(_path: string): Promise<{ mime: string; data: Buffer } | null> {
  throw new Error('not built yet');
}

/** Change the tag. All other frames, the cover and the audio stay the same, byte for byte. Returns the tag bytes from before, for undo. */
export function writeMp3(_path: string, _change: Mp3Change): Promise<Buffer> {
  throw new Error('not built yet');
}

/** Put the tag bytes from before the write back. */
export function restoreMp3(_path: string, _tag: Buffer): Promise<void> {
  throw new Error('not built yet');
}
