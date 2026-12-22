/**
 * ID3 tags of version 2.3 and 2.4 as a list of frames.
 * A frame keeps its bytes from the file, so a frame that nobody changes goes back as it was.
 */

export interface Frame {
  id: string;
  /** Header and body, as in the file. */
  bytes: Buffer;
}

export interface Tag {
  /** Length in the file, with header and padding. 0 when the file has no tag. */
  length: number;
  version: number;
  frames: Frame[];
  /** Version 2.4: readers undo the unsynchronisation of every frame, also of new ones. */
  unsynchronised: boolean;
  /** Version 2.4 from an old iTunes: the frame sizes are plain numbers. */
  plainSizes: boolean;
  /** Why the tag cannot be written again without a loss, or null. */
  locked: string | null;
}

const HEADER = 10;
const PADDING = 4096;
const UNSYNCHRONISED = 0x80;
const EXTENDED = 0x40;
const FOOTER = 0x10;

const readSafe = (b: Buffer, at: number) => (b[at] << 21) | (b[at + 1] << 14) | (b[at + 2] << 7) | b[at + 3];
const readPlain = (b: Buffer, at: number) => b.readUInt32BE(at);

function safeNumber(n: number): Buffer {
  return Buffer.from([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

function plainNumber(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}

/** Remove the zero after each 0xFF. */
function synchronise(data: Buffer): Buffer {
  const out = Buffer.alloc(data.length);
  let length = 0;
  for (let i = 0; i < data.length; i++) {
    out[length++] = data[i];
    if (data[i] === 0xff && data[i + 1] === 0) i++;
  }
  return out.subarray(0, length);
}

function unsynchronise(data: Buffer): Buffer {
  const out: number[] = [];
  data.forEach((byte, i) => {
    out.push(byte);
    const next = data[i + 1] ?? 0;
    if (byte === 0xff && (next === 0 || next >= 0xe0)) out.push(0);
  });
  return Buffer.from(out);
}

/** The length of the tag from the first 10 bytes of a file. 0 when there is no tag. */
export function tagLength(head: Buffer): number {
  if (head.length < HEADER || head.toString('latin1', 0, 3) !== 'ID3') return 0;
  return HEADER + readSafe(head, 6) + (head[3] === 4 && head[5] & FOOTER ? HEADER : 0);
}

function readFrames(data: Buffer, start: number, size: typeof readSafe): { frames: Frame[]; clean: boolean } {
  const frames: Frame[] = [];
  let at = start;
  while (at + HEADER <= data.length) {
    const id = data.toString('latin1', at, at + 4);
    const end = at + HEADER + size(data, at + 4);
    if (!/^[A-Z0-9]{3}[A-Z0-9 \0]$/.test(id) || end > data.length) break;
    frames.push({ id, bytes: data.subarray(at, end) });
    at = end;
  }
  return { frames, clean: data.subarray(at).every((byte) => byte === 0) };
}

/** Read a tag. `bytes` are the first bytes of the file, `tagLength` long. */
export function parseTag(bytes: Buffer): Tag {
  const empty: Tag = { length: 0, version: 4, frames: [], unsynchronised: false, plainSizes: false, locked: null };
  if (!bytes.length) return empty;
  const version = bytes[3];
  const flags = bytes[5];
  const known = { ...empty, length: bytes.length, version };
  if (version !== 3 && version !== 4) return { ...known, locked: 'The tag of this file is too old. Musicky cannot change it without a loss.' };
  const stored = bytes.subarray(HEADER, HEADER + readSafe(bytes, 6));
  const data = version === 3 && flags & UNSYNCHRONISED ? synchronise(stored) : stored;
  const start = !(flags & EXTENDED) || data.length < 4 ? 0 : version === 3 ? 4 + readPlain(data, 0) : readSafe(data, 0);
  const read = readFrames(data, start, version === 3 ? readPlain : readSafe);
  const plain = version === 4 && !read.clean ? readFrames(data, start, readPlain) : null;
  const { frames, clean } = plain?.clean ? plain : read;
  return {
    ...known,
    frames,
    unsynchronised: version === 4 && (flags & UNSYNCHRONISED) !== 0,
    plainSizes: plain?.clean ?? false,
    locked: clean && bytes.length === tagLength(bytes) ? null : 'The tag of this file is damaged. Musicky cannot change it without a loss.',
  };
}

/** The content of a frame, or null when it is compressed or encrypted. */
export function frameBody(tag: Tag, { bytes }: Frame): Buffer | null {
  const flags = bytes[9];
  if (tag.version === 3) return flags & 0xc0 ? null : bytes.subarray(HEADER + (flags & 0x20 ? 1 : 0));
  if (flags & 0x0c) return null;
  const data = bytes.subarray(HEADER + (flags & 0x40 ? 1 : 0) + (flags & 0x01 ? 4 : 0));
  return tag.unsynchronised || flags & 0x02 ? synchronise(data) : data;
}

export function makeFrame(tag: Tag, id: string, body: Buffer): Frame {
  const data = tag.unsynchronised ? unsynchronise(body) : body;
  const size = tag.version === 3 || tag.plainSizes ? plainNumber(data.length) : safeNumber(data.length);
  return { id, bytes: Buffer.concat([Buffer.from(id, 'latin1'), size, Buffer.from([0, tag.unsynchronised ? 0x02 : 0]), data]) };
}

/** The bytes of the tag with these frames. It keeps the length of the old tag when the frames fit, so the audio does not move. */
export function buildTag(tag: Tag, frames: Frame[]): Buffer {
  const content = Buffer.concat(frames.map((f) => f.bytes));
  const needed = HEADER + content.length;
  const length = needed <= tag.length ? tag.length : needed + PADDING;
  const flags = tag.unsynchronised ? UNSYNCHRONISED : 0;
  return Buffer.concat([Buffer.from('ID3'), Buffer.from([tag.version, 0, flags]), safeNumber(length - HEADER), content, Buffer.alloc(length - needed)]);
}

const LATIN = 0;
const UTF16 = 1;
const UTF16_BIG = 2;
const UTF8 = 3;
const isWide = (encoding: number) => encoding === UTF16 || encoding === UTF16_BIG;

/** The mark between two texts in one frame. */
export const textEnd = (encoding: number) => Buffer.alloc(isWide(encoding) ? 2 : 1);

/** Split at the first end mark. */
export function splitText(encoding: number, bytes: Buffer): [Buffer, Buffer] {
  const step = isWide(encoding) ? 2 : 1;
  for (let i = 0; i + step <= bytes.length; i += step) {
    if (bytes[i] === 0 && bytes[i + step - 1] === 0) return [bytes.subarray(0, i), bytes.subarray(i + step)];
  }
  return [bytes, Buffer.alloc(0)];
}

export function decodeText(encoding: number, bytes: Buffer): string {
  if (!isWide(encoding)) return bytes.toString(encoding === UTF8 ? 'utf8' : 'latin1');
  const big = encoding === UTF16_BIG || (bytes[0] === 0xfe && bytes[1] === 0xff);
  const little = big ? Buffer.from(bytes.subarray(0, bytes.length & ~1)).swap16() : bytes;
  return little.toString('utf16le').replace(/^\ufeff/, '');
}

/** The encoding that a new text gets: the wanted one when it can hold the text, else Unicode. */
export function encodingFor(tag: Tag, wanted: number, text: string): number {
  return wanted === LATIN && /[^\0-\xff]/.test(text) ? (tag.version === 3 ? UTF16 : UTF8) : wanted;
}

export function encodeText(encoding: number, text: string): Buffer {
  if (!isWide(encoding)) return Buffer.from(text, encoding === UTF8 ? 'utf8' : 'latin1');
  return encoding === UTF16 ? Buffer.from(`\ufeff${text}`, 'utf16le') : Buffer.from(text, 'utf16le').swap16();
}
