import { open, stat, type FileHandle } from 'node:fs/promises';
import { toCamelot } from '../core/key';
import { said } from '../core/said';
import type { HiddenTag, Release } from '../core/types';
import { ChangedError, changeFile, hashOf } from './files';
import { packHiddenTag, sameKnowledge, unpackHiddenTag } from './hiddenTag';
import { parseTag, tagLength, type Attachment, type Picture, type Tag } from './id3';
import { UserError } from './userError';

/** What Musicky reads from the tag of an MP3 file. */
export interface Mp3Info {
  artist: string | null;
  title: string | null;
  /** Camelot notation. */
  key: string | null;
  energy: number | null;
  genres: string[];
  release: Release;
  /** Hash of the picture. Null when there is no picture. */
  cover: string | null;
  /** Hashtags in the comment, without the "#" and without the phase that Musicky wrote. */
  tags: string[];
  hidden: HiddenTag | null;
}

export interface Mp3Change {
  /** The analysis for the hidden frame. Undefined leaves the frame as it is. */
  hidden?: HiddenTag;
  /** Hashtags for the comment. All other words of the comment stay. Undefined leaves the comment as it is. */
  tags?: string[];
}

export async function readMp3Info(path: string): Promise<Mp3Info> {
  const tag = parseTag(await readTag(path));
  const hidden = hiddenIn(tag);
  const energy = Number(tag.userText('EnergyLevel'));
  const cover = tag.picture();
  return {
    artist: tag.text('TPE1'),
    title: tag.text('TIT2'),
    key: toCamelot(tag.text('TKEY') ?? ''),
    energy: energy >= 1 && energy <= 10 ? Math.round(energy) : null,
    genres: genresIn(tag.text('TCON') ?? ''),
    cover: cover && hashOf(cover.data).slice(0, 12),
    // The phase is a hashtag too. It is also a tag only when the person gave the song this word.
    tags: splitComment(tag.comment() ?? '').hashtags.map(fromHashtag).filter((t) => t !== hidden?.phase || hidden.tags.includes(t)),
    hidden,
    release: releaseIn(tag.text),
  };
}

export const readCover = async (path: string): Promise<Picture | null> => parseTag(await readTag(path)).picture();

export interface TagPreview {
  before: Buffer;
  /** The same bytes as `before` when nothing changes. */
  after: Buffer;
  changed: (keyof Mp3Change)[];
  /** The hidden tag that is in the file now. */
  hidden: HiddenTag | null;
}

/** Calculate the tag bytes with a change. All other frames stay the same, byte for byte. It does not write. */
export async function previewMp3(path: string, { hidden: wanted, tags }: Mp3Change): Promise<TagPreview> {
  const before = await readTag(path);
  const tag = parseTag(before);
  const hidden = hiddenIn(tag);
  const { words, hashtags: old } = splitComment(tag.comment() ?? '');
  const hashtags = (tags?.map(toHashtag) ?? old).join(' ');
  const attachment = wanted && !sameKnowledge(wanted, hidden) && { ...MUSICKY, data: packHiddenTag(wanted) };
  const comment = hashtags !== old.join(' ') && [words, hashtags].filter(Boolean).join(' ');
  const changed: TagPreview['changed'] = [];
  if (attachment) changed.push('hidden');
  if (comment !== false) changed.push('tags');
  if (!changed.length) return { before, after: before, changed, hidden };
  if (!before.length && !(await startsWithMpeg(path))) throw new UserError(said('server_not_mp3'), 500);
  return { before, after: tag.change({ ...(attachment && { attachment }), ...(comment !== false && { comment }) }), changed, hidden };
}

const MUSICKY: Attachment = { mime: 'application/gzip', file: 'musicky.json.gz', name: 'Musicky' };
function hiddenIn(tag: Tag): HiddenTag | null {
  const data = tag.attachment(MUSICKY);
  return data && unpackHiddenTag(data);
}

/** Put these tag bytes in front of the audio. `expected` is the hash of the tag that the file has now. */
export async function replaceTag(path: string, expected: string | null, tag: Buffer): Promise<void> {
  const seen = await stat(path);
  const old = await readTag(path);
  if (old.equals(tag)) return;
  if (hashOf(old) !== expected) throw new ChangedError();
  await changeFile(path, seen, (clone) => using(path, 'r', (source) => using(clone, 'r+', (target) => putTag(source, target, old.length, tag))));
}

/** Write the tag into the copy of the file, move the sound when the length of the tag changes, and compare the sound with the file. */
async function putTag(source: FileHandle, target: FileHandle, oldLength: number, tag: Buffer): Promise<void> {
  await target.write(tag, 0, tag.length, 0);
  if (tag.length !== oldLength) {
    await eachChunk(source, oldLength, (chunk, at) => target.write(chunk, 0, chunk.length, tag.length + at));
    await target.truncate((await source.stat()).size - oldLength + tag.length);
  }
  await target.sync();
  const same = (await readAt(target, 0, tag.length)).equals(tag) && (await sameAudio(source, oldLength, target, tag.length));
  if (!same) throw new UserError(said('server_copy_wrong'), 500);
}

/** Shops write one genre or a list. Old programs add the number of the genre. */
const genresIn = (text: string) => [...new Set(text.split(/[,;]/).map((genre) => genre.trim()).filter((genre) => /\D/.test(genre)))];

/** What the shops write about the release. In old tags, the year is in a different frame. */
function releaseIn(text: (frame: string) => string | null): Release {
  const year = Number(/\b(?:19|20)\d\d\b/.exec(['TDRC', 'TYER', 'TDRL', 'TDOR'].map((id) => text(id) ?? '').join(' '))?.[0]);
  const isrc = (text('TSRC') ?? '').toUpperCase().replace(/[^A-Z\d]/g, '');
  return {
    album: text('TALB') ?? undefined,
    label: text('TPUB') ?? undefined,
    year: year || undefined,
    remixer: text('TPE4') ?? undefined,
    isrc: /^[A-Z]{2}[A-Z\d]{3}\d{7}$/.test(isrc) ? isrc : undefined,
  };
}

/** A hashtag of a tag has a letter, an emoji or a "_". So "#42" is a plain word, and the tag "90" is "#_90". */
const HAS_SIGN = /[\p{L}\p{Extended_Pictographic}_]/u;
/** Hashtags as they are in the comment. A tag can have spaces, a hashtag cannot: "deep house" is "#deep_house". */
export const toHashtag = (tag: string) => {
  const word = tag.trim().replace(/_/g, '__').replace(/\s+/g, '_');
  return HAS_SIGN.test(word) ? `#${word}` : `#_${word}`;
};
export const fromHashtag = (word: string) => word.slice(1).replace(/__|_/g, (m) => (m === '__' ? '_' : ' ')).trim();
/** Tags are at the start or at the end of the comment, and the first one has a letter or an emoji. "Shop #42" and "see #7 for the edit" are plain words. */
const TAGS_AT_START = /^(?:#\S*[\p{L}\p{Extended_Pictographic}_]\S*(?:\s+|$))+/u;
const TAGS_AT_END = /(?:^|\s+)#\S*[\p{L}\p{Extended_Pictographic}_]\S*(?:\s+#\S+)*\s*$/u;
function splitComment(comment: string): { words: string; hashtags: string[] } {
  const start = TAGS_AT_START.exec(comment)?.[0] ?? '';
  const end = TAGS_AT_END.exec(comment.slice(start.length))?.[0] ?? '';
  return { words: comment.slice(start.length, comment.length - end.length), hashtags: `${start} ${end}`.split(/\s+/).filter(Boolean) };
}

// ---- Files ----

const CHUNK = 4 * 1024 * 1024;

async function using<R>(path: string, flags: string, work: (file: FileHandle) => Promise<R>): Promise<R> {
  const file = await open(path, flags);
  try {
    return await work(file);
  } finally {
    await file.close();
  }
}

const readTag = (path: string) => using(path, 'r', async (file) => readAt(file, 0, tagLength(await readAt(file, 0, 10))));

/** The first bits of a frame of MPEG sound are all 1. */
async function startsWithMpeg(path: string): Promise<boolean> {
  const [first, second] = await using(path, 'r', (file) => readAt(file, 0, 2));
  return first === 0xff && second >= 0xe0;
}

async function readAt(file: FileHandle, at: number, length: number): Promise<Buffer> {
  const { bytesRead, buffer } = await file.read(Buffer.allocUnsafe(length), 0, length, at);
  return buffer.subarray(0, bytesRead);
}

/** Read the audio part in pieces. `at` counts from the start of the audio. */
async function eachChunk(file: FileHandle, start: number, use: (chunk: Buffer, at: number) => Promise<unknown>): Promise<void> {
  for (let at = 0; ; at += CHUNK) {
    const chunk = await readAt(file, start + at, CHUNK);
    if (!chunk.length) return;
    await use(chunk, at);
  }
}

async function sameAudio(source: FileHandle, sourceStart: number, target: FileHandle, targetStart: number): Promise<boolean> {
  let same = (await source.stat()).size - sourceStart === (await target.stat()).size - targetStart;
  await eachChunk(source, sourceStart, async (chunk, at) => {
    same &&= chunk.equals(await readAt(target, targetStart + at, chunk.length));
  });
  return same;
}
