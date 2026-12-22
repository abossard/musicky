import { open, type FileHandle } from 'node:fs/promises';
import { gunzipSync, gzipSync } from 'node:zlib';
import { toCamelot } from '../core/key';
import type { HiddenTag } from '../core/types';
import { ChangedError, changeFile, hashOf } from './files';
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

export interface TagPreview {
  before: Buffer;
  /** The same bytes as `before` when nothing changes. */
  after: Buffer;
  changed: (keyof Mp3Change)[];
}

/** Calculate the tag bytes with a change. All other frames stay the same, byte for byte. It does not write. */
export async function previewMp3(path: string, change: Mp3Change): Promise<TagPreview> {
  const before = await readTag(path);
  const tag = parseTag(before);
  const { frames, changed } = changeFrames(tag, change);
  if (!changed.length) return { before, after: before, changed };
  if (tag.locked) throw new Error(tag.locked);
  const after = buildTag(tag, frames);
  const written = parseTag(after).frames;
  if (written.length !== frames.length || !written.every((f, i) => f.bytes.equals(frames[i].bytes))) throw new Error('Musicky cannot write the tag of this file without a loss.');
  return { before, after, changed };
}

/** Put these tag bytes in front of the audio. `expected` is the hash of the tag that the file has now. */
export async function replaceTag(path: string, expected: string | null, tag: Buffer): Promise<void> {
  const old = await readTag(path);
  if (old.equals(tag)) return;
  if (hashOf(old) !== expected) throw new ChangedError();
  await changeFile(path, async (clone) => {
    const [source, target] = await Promise.all([open(path), open(clone, 'r+')]);
    try {
      await target.write(tag, 0, tag.length, 0);
      if (tag.length !== old.length) {
        await eachChunk(source, old.length, (chunk, at) => target.write(chunk, 0, chunk.length, tag.length + at));
        await target.truncate((await source.stat()).size - old.length + tag.length);
      }
      await target.sync();
      const same = (await readAt(target, 0, tag.length)).equals(tag) && (await sameAudio(source, old.length, target, tag.length));
      if (!same) throw new Error('The copy was not correct. The file did not change.');
    } finally {
      await Promise.all([source.close(), target.close()]);
    }
  });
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

function changeFrames(tag: Tag, { hidden, tags }: Mp3Change): { frames: Frame[]; changed: (keyof Mp3Change)[] } {
  const comment = findComment(tag);
  const oldHashtags = (comment?.text.match(HASHTAG) ?? []).join(' ');
  const hashtags = tags?.map(toHashtag).join(' ') ?? oldHashtags;
  const changed: (keyof Mp3Change)[] = [];
  let { frames } = tag;
  if (hidden && !sameAnalysis(hidden, hiddenOf(tag))) {
    const data = gzipSync(JSON.stringify(hidden), { level: 9 });
    frames = put(frames, tag.frames.find((f) => isHidden(tag, f)), makeFrame(tag, 'GEOB', Buffer.concat([HIDDEN_HEAD, data])));
    changed.push('hidden');
  }
  if (hashtags !== oldHashtags) {
    const words = comment?.text.replace(/(^|\s)#\S+/g, '');
    const text = [words, hashtags].filter(Boolean).join(' ');
    const encoding = encodingFor(tag, comment?.encoding ?? 0, text);
    const language = comment?.language ?? Buffer.from('eng');
    const body = Buffer.concat([Buffer.from([encoding]), language, encodeText(encoding, ''), textEnd(encoding), encodeText(encoding, text)]);
    frames = put(frames, comment?.frame, makeFrame(tag, 'COMM', body));
    changed.push('tags');
  }
  return { frames, changed };
}

const sameAnalysis = (a: HiddenTag, b: HiddenTag | null) => b != null && JSON.stringify({ ...a, written: '' }) === JSON.stringify({ ...b, written: '' });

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
