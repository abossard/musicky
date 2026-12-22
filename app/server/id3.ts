/**
 * ID3 tags of version 2.3 and 2.4. This is the only file that knows their form.
 * A frame keeps its bytes from the file, so a frame that nobody changes goes back as it was.
 */

export interface Picture {
  mime: string;
  data: Buffer;
}

/** The name of a file inside a tag. */
export interface Attachment {
  mime: string;
  file: string;
  name: string;
}

export interface TagChange {
  /** The new comment that players show. */
  comment?: string;
  attachment?: Attachment & { data: Buffer };
}

export interface Tag {
  /** Why the tag cannot be written again without a loss, or null. */
  locked: string | null;
  /** All frames in the order of the file. A body is null when it is compressed or encrypted. */
  frames: { id: string; body: Buffer | null }[];
  /** A text frame, such as TIT2. More than one value: with a comma between them. */
  text(id: string): string | null;
  /** A text that a program keeps under its own name. */
  userText(name: string): string | null;
  /** The comment that players show. Comments with a name belong to other programs. */
  comment(): string | null;
  /** The front cover, else the first picture. */
  picture(): Picture | null;
  attachment(name: Attachment): Buffer | null;
  /** The bytes of the tag with this change. The length stays when the content fits, so the sound does not move. Fails when other content would get lost. */
  change(change: TagChange): Buffer;
}

/** The length of the tag from the first 10 bytes of a file. 0 when there is no tag. */
export function tagLength(head: Buffer): number {
  if (head.length < HEADER || head.toString('latin1', 0, 3) !== 'ID3') return 0;
  return HEADER + readSafe(head, 6) + (head[3] === 4 && head[5] & FOOTER ? HEADER : 0);
}

/** Read a tag. `bytes` are the first bytes of the file, `tagLength` long. */
export function parseTag(bytes: Buffer): Tag {
  const { form, frames, locked } = parse(bytes);
  const bodies = (id: string) => frames.filter((f) => f.id === id).flatMap((f) => bodyOf(form, f) ?? []);
  const isAttachment = (name: Attachment) => (frame: Frame) => frame.id === 'GEOB' && (bodyOf(form, frame)?.subarray(0, headOf(name).length).equals(headOf(name)) ?? false);
  return {
    locked,
    frames: frames.map((frame) => ({ id: frame.id, body: bodyOf(form, frame) })),
    text(id) {
      const [body] = bodies(id);
      if (!body?.length) return null;
      const values = decode(body[0], body.subarray(1)).split('\0').map((v) => v.trim()).filter(Boolean);
      return values.join(', ') || null;
    },
    userText(name) {
      for (const body of bodies('TXXX')) {
        const [key, value] = split(body[0], body.subarray(1));
        if (decode(body[0], key) === name) return withoutEnd(decode(body[0], value));
      }
      return null;
    },
    comment: () => findComment(form, frames)?.text ?? null,
    picture() {
      const pictures = bodies('APIC').map((body) => {
        const [mime, rest] = split(LATIN, body.subarray(1));
        const [, data] = split(body[0], rest.subarray(1));
        return { mime: mime.toString('latin1'), kind: rest[0], data };
      });
      const cover = pictures.find((p) => p.kind === FRONT_COVER) ?? pictures[0];
      if (!cover?.data.length || cover.mime === LINK) return null;
      return { mime: cover.mime.includes('/') ? cover.mime : `image/${cover.mime.toLowerCase() || 'jpeg'}`, data: cover.data };
    },
    attachment: (name) => {
      const frame = frames.find(isAttachment(name));
      return frame ? bodyOf(form, frame)!.subarray(headOf(name).length) : null;
    },
    change({ comment, attachment }) {
      if (locked) throw new Error(locked);
      let next = frames;
      if (attachment) next = put(next, next.find(isAttachment(attachment)), makeFrame(form, 'GEOB', Buffer.concat([headOf(attachment), attachment.data])));
      if (comment != null) {
        const old = findComment(form, frames);
        next = put(next, old?.frame, commentFrame(form, comment, old));
      }
      const after = build(form, next);
      const written = parse(after).frames;
      if (written.length !== next.length || !written.every((f, i) => f.bytes.equals(next[i].bytes))) throw new Error('Musicky cannot write the tag of this file without a loss.');
      return after;
    },
  };
}

// ---- Frames ----

interface Frame {
  id: string;
  /** Header and body, as in the file. */
  bytes: Buffer;
}

/** How this tag writes its frames. */
interface Form {
  /** Length in the file, with header and padding. 0 when the file has no tag. */
  length: number;
  version: number;
  /** Version 2.4: readers undo the unsynchronisation of every frame, also of new ones. */
  unsynchronised: boolean;
  /** Version 2.4 from an old iTunes: the frame sizes are plain numbers. */
  plainSizes: boolean;
}

const HEADER = 10;
const PADDING = 4096;
const UNSYNCHRONISED = 0x80;
const EXTENDED = 0x40;
const FOOTER = 0x10;
const FRONT_COVER = 3;
/** The kind of a picture that is only an address. */
const LINK = '-->';

function parse(bytes: Buffer): { form: Form; frames: Frame[]; locked: string | null } {
  const form: Form = { length: bytes.length, version: bytes[3] ?? 4, unsynchronised: false, plainSizes: false };
  if (!bytes.length) return { form, frames: [], locked: null };
  const { version } = form;
  const flags = bytes[5];
  if (version !== 3 && version !== 4) return { form, frames: [], locked: 'The tag of this file is too old. Musicky cannot change it without a loss.' };
  const stored = bytes.subarray(HEADER, HEADER + readSafe(bytes, 6));
  const data = version === 3 && flags & UNSYNCHRONISED ? synchronise(stored) : stored;
  const start = !(flags & EXTENDED) || data.length < 4 ? 0 : version === 3 ? 4 + readPlain(data, 0) : readSafe(data, 0);
  const read = readFrames(data, start, version === 3 ? readPlain : readSafe);
  const plain = version === 4 && !read.clean ? readFrames(data, start, readPlain) : null;
  const { frames, clean } = plain?.clean ? plain : read;
  return {
    form: { ...form, unsynchronised: version === 4 && (flags & UNSYNCHRONISED) !== 0, plainSizes: plain?.clean ?? false },
    frames,
    locked: clean && bytes.length === tagLength(bytes) ? null : 'The tag of this file is damaged. Musicky cannot change it without a loss.',
  };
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

function build({ version, unsynchronised, length: old }: Form, frames: Frame[]): Buffer {
  const content = Buffer.concat(frames.map((f) => f.bytes));
  const needed = HEADER + content.length;
  const length = needed <= old ? old : needed + PADDING;
  return Buffer.concat([Buffer.from('ID3'), Buffer.from([version, 0, unsynchronised ? UNSYNCHRONISED : 0]), safeNumber(length - HEADER), content, Buffer.alloc(length - needed)]);
}

function bodyOf({ version, unsynchronised }: Form, { bytes }: Frame): Buffer | null {
  const flags = bytes[9];
  if (version === 3) return flags & 0xc0 ? null : bytes.subarray(HEADER + (flags & 0x20 ? 1 : 0));
  if (flags & 0x0c) return null;
  const data = bytes.subarray(HEADER + (flags & 0x40 ? 1 : 0) + (flags & 0x01 ? 4 : 0));
  return unsynchronised || flags & 0x02 ? synchronise(data) : data;
}

function makeFrame({ version, unsynchronised, plainSizes }: Form, id: string, body: Buffer): Frame {
  const data = unsynchronised ? unsynchronise(body) : body;
  const size = version === 3 || plainSizes ? plainNumber(data.length) : safeNumber(data.length);
  return { id, bytes: Buffer.concat([Buffer.from(id, 'latin1'), size, Buffer.from([0, unsynchronised ? 0x02 : 0]), data]) };
}

const put = (frames: Frame[], old: Frame | undefined, fresh: Frame) => (old ? frames.map((f) => (f === old ? fresh : f)) : [...frames, fresh]);

const headOf = ({ mime, file, name }: Attachment) => Buffer.from(`\0${mime}\0${file}\0${name}\0`, 'latin1');

interface Comment {
  frame: Frame;
  encoding: number;
  language: Buffer;
  text: string;
}

function findComment(form: Form, frames: Frame[]): Comment | null {
  const plain = frames.flatMap((frame): Comment[] => {
    const body = frame.id === 'COMM' ? bodyOf(form, frame) : null;
    if (!body) return [];
    const [name, value] = split(body[0], body.subarray(4));
    if (decode(body[0], name)) return [];
    return [{ frame, encoding: body[0], language: body.subarray(1, 4), text: withoutEnd(decode(body[0], value)) }];
  });
  return plain.find((c) => c.language.toString('latin1') === 'eng') ?? plain[0] ?? null;
}

/** It keeps the encoding of the old comment when that can hold the text, else it uses Unicode. */
function commentFrame(form: Form, text: string, old: Comment | null): Frame {
  const wanted = old?.encoding ?? LATIN;
  const encoding = wanted === LATIN && /[^\0-\xff]/.test(text) ? (form.version === 3 ? UTF16 : UTF8) : wanted;
  const end = Buffer.alloc(isWide(encoding) ? 2 : 1);
  return makeFrame(form, 'COMM', Buffer.concat([Buffer.from([encoding]), old?.language ?? Buffer.from('eng'), encode(encoding, ''), end, encode(encoding, text)]));
}

// ---- Numbers ----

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

// ---- Texts ----

const LATIN = 0;
const UTF16 = 1;
const UTF16_BIG = 2;
const UTF8 = 3;
const isWide = (encoding: number) => encoding === UTF16 || encoding === UTF16_BIG;

const withoutEnd = (text: string) => text.replace(/\0+$/, '');

/** Split at the first end mark. */
function split(encoding: number, bytes: Buffer): [Buffer, Buffer] {
  const step = isWide(encoding) ? 2 : 1;
  for (let i = 0; i + step <= bytes.length; i += step) {
    if (bytes[i] === 0 && bytes[i + step - 1] === 0) return [bytes.subarray(0, i), bytes.subarray(i + step)];
  }
  return [bytes, Buffer.alloc(0)];
}

function decode(encoding: number, bytes: Buffer): string {
  if (!isWide(encoding)) return bytes.toString(encoding === UTF8 ? 'utf8' : 'latin1');
  const big = encoding === UTF16_BIG || (bytes[0] === 0xfe && bytes[1] === 0xff);
  const little = big ? Buffer.from(bytes.subarray(0, bytes.length & ~1)).swap16() : bytes;
  return little.toString('utf16le').replace(/^\ufeff/, '');
}

function encode(encoding: number, text: string): Buffer {
  if (!isWide(encoding)) return Buffer.from(text, encoding === UTF8 ? 'utf8' : 'latin1');
  return encoding === UTF16 ? Buffer.from(`\ufeff${text}`, 'utf16le') : Buffer.from(text, 'utf16le').swap16();
}
