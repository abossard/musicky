import { createHash } from 'node:crypto';

/* The sound of an MP3 file as one number. Bossylights calculates the same one, so both programs find a song again after a program changed its tags or its place. */

const text = (file: Buffer, at: number, length: number) => file.toString('latin1', at, at + length);

/** The length of the ID3v2 tag that starts here. Its size has 7 bits in each byte. */
function id3Length(file: Buffer, at: number): number {
  if (text(file, at, 3) !== 'ID3' || file.length < at + 10) return 0;
  const size = [6, 7, 8, 9].reduce((all, i) => all * 128 + (file[at + i] & 0x7f), 0);
  const hasFooter = (file[at + 5] & 0x10) !== 0;
  return 10 + size + (hasFooter ? 10 : 0);
}

const APE_FOOTER = 32;
/** The length of the APEv2 tag that ends here. Its size has no header. */
function apeLength(file: Buffer, end: number): number {
  const footer = end - APE_FOOTER;
  if (footer < 0 || text(file, footer, 8) !== 'APETAGEX') return 0;
  const hasHeader = (file.readUInt32LE(footer + 20) & 0x80000000) !== 0;
  return file.readUInt32LE(footer + 12) + (hasHeader ? APE_FOOTER : 0);
}

const ID3V1 = 128;
/** Kilobits for each second in a layer 3 frame, by the number in its head: MPEG 1, then MPEG 2 and 2.5. */
const BITRATES = [
  [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
];
const RATES = [44100, 48000, 32000];

/** The length of the layer 3 frame that starts here. 0: there is none. */
function frameLength(file: Buffer, at: number): number {
  if (at + 4 > file.length || file[at] !== 0xff || (file[at + 1] & 0xe0) !== 0xe0 || (file[at + 1] & 0x06) !== 0x02) return 0;
  const version = (file[at + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const bitrate = BITRATES[version === 3 ? 0 : 1][file[at + 2] >> 4];
  const rate = RATES[(file[at + 2] >> 2) & 3] / { 3: 1, 2: 2, 0: 4 }[version as 0 | 2 | 3];
  if (!bitrate || !rate) return 0;
  return Math.floor(((version === 3 ? 144 : 72) * bitrate * 1000) / rate) + ((file[at + 2] >> 1) & 1);
}

/** SHA-256 of the MPEG audio frames: without the tags, and without a first frame that only holds data about the file. */
export function audioHash(file: Buffer): string {
  let start = id3Length(file, 0);
  while (file[start] === 0) start++; // Some programs leave empty bytes after the tag.
  let end = file.length;
  if (text(file, end - ID3V1, 3) === 'TAG') end -= ID3V1;
  end -= apeLength(file, end);
  const length = frameLength(file, start);
  const head = file.subarray(start, start + Math.min(length, 200));
  if (['Xing', 'Info', 'VBRI'].some((word) => head.includes(word, 0, 'latin1'))) start += length;
  return createHash('sha256').update(file.subarray(start, Math.max(start, end))).digest('hex');
}
