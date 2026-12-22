import { randomUUID } from 'node:crypto';
import { constants, type Stats } from 'node:fs';
import { copyFile, open, rename, rm, stat, type FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { toCamelot } from '../core/keys';
import type { HiddenTag } from '../core/types';
import { buildTag, decodeText, encodeText, encodingFor, frameBody, makeFrame, parseTag, splitText, tagLength, textEnd, type Frame, type Tag } from './id3';

/** What Musicky reads from the tag of an MP3 file. */
export interface Mp3Info {
  artist: string | null;
  title: string | null;
  /** Camelot notation. */
  key: string | null;
  energy: number | null;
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
  const hidden = hiddenOf(tag);
  const energy = Number(userText(tag, 'EnergyLevel'));
  return {
    artist: text(tag, 'TPE1'),
    title: text(tag, 'TIT2'),
    key: toCamelot(text(tag, 'TKEY') ?? ''),
    energy: energy >= 1 && energy <= 10 ? Math.round(energy) : null,
    tags: hashtagsIn(findComment(tag)?.text ?? '').filter((t) => t !== hidden?.phase || hidden.tags.includes(t)),
    hidden,
  };
}

export async function readCover(path: string): Promise<{ mime: string; data: Buffer } | null> {
  const tag = parseTag(await readTag(path));
  const pictures = bodies(tag, 'APIC').map((body) => {
    const [mime, rest] = splitText(0, body.subarray(1));
    const [, data] = splitText(body[0], rest.subarray(1));
    return { mime: mime.toString('latin1'), kind: rest[0], data };
  });
  const cover = pictures.find((p) => p.kind === FRONT_COVER) ?? pictures[0];
  if (!cover?.data.length || cover.mime === '-->') return null;
  return { mime: cover.mime.includes('/') ? cover.mime : `image/${cover.mime.toLowerCase() || 'jpeg'}`, data: cover.data };
}

/** Change the tag. All other frames, the cover and the audio stay the same, byte for byte. Returns the tag bytes from before, for undo. */
export async function writeMp3(path: string, change: Mp3Change): Promise<Buffer> {
  const before = await readTag(path);
  const tag = parseTag(before);
  const frames = changeFrames(tag, change);
  if (frames === tag.frames) return before;
  if (tag.locked) throw new Error(tag.locked);
  await replaceTag(path, before, buildTag(tag, frames), (written) => {
    const same = written.length === frames.length && written.every((f, i) => f.bytes.equals(frames[i].bytes));
    if (!same) throw new Error('The new tag was not correct. The file did not change.');
  });
  return before;
}

/** Put the tag bytes from before the write back. */
export async function restoreMp3(path: string, tag: Buffer): Promise<void> {
  const now = await readTag(path);
  if (!now.equals(tag)) await replaceTag(path, now, tag);
}

/** Hashtags as they are in the comment. A tag can have spaces, a hashtag cannot: "deep house" is "#deep_house". */
export const toHashtag = (tag: string) => `#${tag.trim().replace(/_/g, '__').replace(/\s+/g, '_')}`;
const fromHashtag = (word: string) => word.slice(1).replace(/__|_/g, (m) => (m === '__' ? '_' : ' '));
const HASHTAG = /(?<!\S)#\S+/g;
const hashtagsIn = (comment: string) => (comment.match(HASHTAG) ?? []).map(fromHashtag);

// ---- Frames ----

const FRONT_COVER = 3;
const HIDDEN_HEAD = Buffer.from('\0application/gzip\0musicky.json.gz\0Musicky\0', 'latin1');

const bodies = (tag: Tag, id: string) => tag.frames.filter((f) => f.id === id).flatMap((f) => frameBody(tag, f) ?? []);

function text(tag: Tag, id: string): string | null {
  const body = bodies(tag, id)[0];
  if (!body?.length) return null;
  const values = decodeText(body[0], body.subarray(1)).split('\0').map((v) => v.trim()).filter(Boolean);
  return values.join(', ') || null;
}

function userText(tag: Tag, description: string): string | null {
  for (const body of bodies(tag, 'TXXX')) {
    const [name, value] = splitText(body[0], body.subarray(1));
    if (decodeText(body[0], name) === description) return decodeText(body[0], value).replace(/\0+$/, '');
  }
  return null;
}

const isHidden = (tag: Tag, frame: Frame) => frame.id === 'GEOB' && (frameBody(tag, frame)?.subarray(0, HIDDEN_HEAD.length).equals(HIDDEN_HEAD) ?? false);

function hiddenOf(tag: Tag): HiddenTag | null {
  const frame = tag.frames.find((f) => isHidden(tag, f));
  if (!frame) return null;
  try {
    const hidden = JSON.parse(gunzipSync(frameBody(tag, frame)!.subarray(HIDDEN_HEAD.length)).toString()) as HiddenTag;
    return hidden.musicky === 1 ? hidden : null;
  } catch {
    return null;
  }
}

/** The comment that players show: the one without a name. Named comments belong to other programs. */
function findComment(tag: Tag): { frame: Frame; encoding: number; language: Buffer; text: string } | null {
  const plain = tag.frames.flatMap((frame) => {
    const body = frame.id === 'COMM' ? frameBody(tag, frame) : null;
    if (!body) return [];
    const [name, value] = splitText(body[0], body.subarray(4));
    if (decodeText(body[0], name)) return [];
    return { frame, encoding: body[0], language: body.subarray(1, 4), text: decodeText(body[0], value).replace(/\0+$/, '') };
  });
  return plain.find((c) => c.language.toString('latin1') === 'eng') ?? plain[0] ?? null;
}

/** The frames after the change, or the same array when there is nothing to change. */
function changeFrames(tag: Tag, { hidden, tags }: Mp3Change): Frame[] {
  let { frames } = tag;
  if (tags) {
    const comment = findComment(tag);
    const hashtags = tags.map(toHashtag).join(' ');
    if (hashtags !== (comment?.text.match(HASHTAG) ?? []).join(' ')) {
      const words = comment?.text.replace(/(^|\s)#\S+/g, '');
      const after = [words, hashtags].filter(Boolean).join(' ');
      const encoding = encodingFor(tag, comment?.encoding ?? 0, after);
      const language = comment?.language ?? Buffer.from('eng');
      const body = Buffer.concat([Buffer.from([encoding]), language, encodeText(encoding, ''), textEnd(encoding), encodeText(encoding, after)]);
      frames = put(frames, comment?.frame, makeFrame(tag, 'COMM', body));
    }
  }
  if (hidden && JSON.stringify(hiddenOf(tag)) !== JSON.stringify(hidden)) {
    const data = gzipSync(JSON.stringify(hidden), { level: 9 });
    frames = put(frames, tag.frames.find((f) => isHidden(tag, f)), makeFrame(tag, 'GEOB', Buffer.concat([HIDDEN_HEAD, data])));
  }
  return frames;
}

const put = (frames: Frame[], old: Frame | undefined, fresh: Frame) => (old ? frames.map((f) => (f === old ? fresh : f)) : [...frames, fresh]);

// ---- Files ----

const CHUNK = 4 * 1024 * 1024;

async function readTag(path: string): Promise<Buffer> {
  const file = await open(path);
  try {
    const head = await readAt(file, 0, 10);
    return await readAt(file, 0, tagLength(head));
  } finally {
    await file.close();
  }
}

async function readAt(file: FileHandle, at: number, length: number): Promise<Buffer> {
  const { bytesRead, buffer } = await file.read(Buffer.allocUnsafe(length), 0, length, at);
  return buffer.subarray(0, bytesRead);
}

/** Write a new tag into a clone, compare the clone with the original, then let it take the place of the original. */
async function replaceTag(path: string, old: Buffer, fresh: Buffer, check: (frames: Frame[]) => void = () => {}): Promise<void> {
  const temporary = join(dirname(path), `.musicky-${randomUUID()}.tmp`);
  const before = await stat(path);
  try {
    // The clone keeps the dates, the rights and the extended attributes.
    await copyFile(path, temporary, constants.COPYFILE_FICLONE);
    const [source, target] = await Promise.all([open(path), open(temporary, 'r+')]);
    try {
      await target.write(fresh, 0, fresh.length, 0);
      if (fresh.length !== old.length) {
        await eachChunk(source, old.length, (chunk, at) => target.write(chunk, 0, chunk.length, fresh.length + at));
        await target.truncate(before.size - old.length + fresh.length);
      }
      await target.sync();
      if (!(await readAt(target, 0, fresh.length)).equals(fresh)) throw new Error('The new tag was not correct. The file did not change.');
      check(parseTag(fresh).frames);
      await compareAudio(source, old.length, target, fresh.length);
    } finally {
      await Promise.all([source.close(), target.close()]);
    }
    if (changed(before, await stat(path))) throw new Error('A different program changed the file at the same time. Try again.');
    await rename(temporary, path);
  } finally {
    await rm(temporary, { force: true });
  }
}

const changed = (a: Stats, b: Stats) => a.size !== b.size || a.mtimeMs !== b.mtimeMs || a.ino !== b.ino;

/** Read the audio part in pieces. `at` counts from the start of the audio. */
async function eachChunk(file: FileHandle, start: number, use: (chunk: Buffer, at: number) => Promise<unknown>): Promise<void> {
  for (let at = 0; ; at += CHUNK) {
    const chunk = await readAt(file, start + at, CHUNK);
    if (!chunk.length) return;
    await use(chunk, at);
  }
}

async function compareAudio(source: FileHandle, sourceStart: number, target: FileHandle, targetStart: number): Promise<void> {
  let length = 0;
  await eachChunk(source, sourceStart, async (chunk, at) => {
    length = at + chunk.length;
    if (!chunk.equals(await readAt(target, targetStart + at, chunk.length))) throw new Error('The sound of the copy was different. The file did not change.');
  });
  if ((await target.stat()).size !== targetStart + length) throw new Error('The sound of the copy was different. The file did not change.');
}
