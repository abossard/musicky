import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeEach, expect, test } from 'vitest';
import type { HiddenTag } from '../core/types';
import { hashOf } from './files';
import { parseTag, tagLength } from './id3';
import { previewMp3, readMp3Info, replaceTag, type Mp3Change } from './mp3';

const FOLDER = join(import.meta.dirname, '../../.work/tests/mp3', String(process.pid));
const FILE = join(FOLDER, 'track.mp3');
beforeEach(() => void (rmSync(FOLDER, { recursive: true, force: true }), mkdirSync(FOLDER, { recursive: true })));
afterAll(() => rmSync(FOLDER, { recursive: true, force: true }));

// ---- Tags made by hand, one for each form that real files can have ----

const AUDIO = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.from(Array.from({ length: 9000 }, (_, i) => (i * 31) % 256)), Buffer.from('TAG'.padEnd(128, '\0'))]);
const number = (n: number) => Buffer.from([n >> 24, n >> 16, n >> 8, n]);
const safe = (n: number) => Buffer.from([n >> 21, n >> 14, n >> 7, n].map((x) => x & 0x7f));
const stuff = (data: Buffer) => Buffer.from([...data].flatMap((byte) => (byte === 0xff ? [0xff, 0] : [byte])));

type Size = (n: number) => Buffer;
const frame = (id: string, body: Buffer | string, size: Size, flags = [0, 0]) => {
  const data = Buffer.from(body as string, 'latin1');
  return Buffer.concat([Buffer.from(id), size(data.length), Buffer.from(flags), data]);
};
const PICTURE = Buffer.concat([Buffer.from('\0image/png\0\x03\0', 'latin1'), Buffer.from(Array.from({ length: 700 }, (_, i) => (i % 3 ? i % 256 : 0xff)))]);
const FOREIGN = '\0application/json\0\0CuePoints\0eyJhbGdvcml0aG0iOjE0fQ==';
const frames = (size: Size, comment: string | null = 'eng\x005A - 6') => [
  frame('TIT2', '\0Hold The Line', size),
  frame('TPE1', '\0Juno Hale', size),
  frame('TKEY', '\0Am', size),
  frame('TXXX', '\0EnergyLevel\0' + '7', size),
  frame('TCON', '\x0018, Tech House,  Tech House, House', size),
  ...(comment == null ? [] : [frame('COMM', `\0${comment}`, size)]),
  frame('COMM', '\0engID3v1 Comment\0Bought in a shop #1', size),
  frame('APIC', PICTURE, size),
  frame('GEOB', FOREIGN, size),
];
const tag = (version: number, flags: number, body: Buffer[], footer = Buffer.alloc(0)) => {
  const data = Buffer.concat(body);
  return Buffer.concat([Buffer.from('ID3'), Buffer.from([version, 0, flags]), safe(data.length), data, footer]);
};

const forms: [string, Buffer][] = [
  ['no tag', Buffer.alloc(0)],
  ['version 2.3', tag(3, 0, frames(number))],
  ['version 2.3 with an extended header', tag(3, 0x40, [number(6), Buffer.alloc(6), ...frames(number)])],
  ['version 2.3 with unsynchronisation', tag(3, 0x80, [stuff(Buffer.concat(frames(number)))])],
  ['version 2.4 with much padding', tag(4, 0, [...frames(safe), Buffer.alloc(6000)])],
  ['version 2.4 with an extended header', tag(4, 0x40, [safe(6), Buffer.from([1, 0]), ...frames(safe)])],
  ['version 2.4 with unsynchronisation', tag(4, 0x80, [...frames(safe).filter((f) => !f.includes('APIC')), frame('APIC', stuff(PICTURE), safe, [0, 2])])],
  ['version 2.4 with sizes as plain numbers', tag(4, 0, [...frames(number), Buffer.alloc(20)])],
  ['version 2.4 with a footer', tag(4, 0x10, frames(safe), Buffer.from('3DI\x04\0\0\0\0\0\0', 'latin1'))],
];

const HIDDEN: HiddenTag = {
  musicky: 3, id: 'a1', analyzer: '2.5.3', written: '2026-12-22T10:00:00.000Z', from: { grid: 'virtualdj', sections: 'person' }, links: [{ to: 'b2', out: 60.5, in: null, rating: 3, note: 'Σ' }], grid: { bpm: 122, period: 0.4918, firstDownbeat: 0.31, confidence: 98 },
  key: '8A', energy: 7, sections: [{ label: 'drop', start: 8, end: 16, energy: 10, confidence: 71, nominal: false }], events: [{ kind: 'drop', bar: 8, time: 16.05 }],
  bars: { energy: Array.from({ length: 300 }, (_, i) => Math.round(Math.abs(Math.sin(i)) * 100) / 100), ramp: Array(300).fill(0) }, phase: 'peak', tags: ['deep house'],
};

const read = (bytes: Buffer) => {
  const length = tagLength(bytes);
  const own = (id: string, body: Buffer) => (id === 'COMM' && !body.includes('ID3v1')) || body.includes('Musicky');
  return { audio: bytes.subarray(length), foreign: parseTag(bytes.subarray(0, length)).frames.map(({ id, body }) => [id, body!] as const).filter(([id, body]) => !own(id, body)) };
};

async function write(change: Mp3Change) {
  const preview = await previewMp3(FILE, change);
  await replaceTag(FILE, hashOf(preview.before), preview.after);
  return preview;
}

test.each(forms)('a file with %s takes the analysis and the hashtags, and undo gives the same bytes', async (_, bytes) => {
  const original = Buffer.concat([bytes, AUDIO]);
  writeFileSync(FILE, original);
  const info = await readMp3Info(FILE);
  if (bytes.length) expect(info).toEqual({ artist: 'Juno Hale', title: 'Hold The Line', key: '8A', energy: 7, genres: ['Tech House', 'House'], cover: expect.any(String), release: {}, tags: [], hidden: null });

  const { before, after, changed } = await write({ hidden: HIDDEN, tags: ['peak', 'deep house', 'a_b', 'Σ', '🔥', '90'] });
  expect(changed).toEqual(['hidden', 'tags']);
  expect(await readMp3Info(FILE)).toEqual({ ...info, hidden: HIDDEN, tags: ['deep house', 'a_b', 'Σ', '🔥', '90'] });
  expect(read(readFileSync(FILE))).toEqual(read(original));

  const again = await previewMp3(FILE, { hidden: { ...HIDDEN, written: 'later' }, tags: ['peak', 'deep house', 'a_b', 'Σ', '🔥', '90'] });
  expect(again.changed).toEqual([]);
  await replaceTag(FILE, hashOf(after), before);
  expect(readFileSync(FILE).equals(original)).toBe(true);
  expect(readdirSync(FOLDER)).toEqual(['track.mp3']);
});

test.each([
  ['5A - 6', ['peak'], '5A - 6 #peak'],
  ['5A - 6 #old #deep_house', ['peak', 'deep house'], '5A - 6 #peak #deep_house'],
  ['#old #dark 5A - 6 #x', ['peak'], '5A - 6 #peak'],
  ['Bought at shop #42, see #7 for the edit, cue #2', ['peak'], 'Bought at shop #42, see #7 for the edit, cue #2 #peak'],
  ['Shop #42 #old #2026', ['peak', '2026'], 'Shop #42 #peak #_2026'],
  ['Shop #42 #_90', ['90'], 'Shop #42 #_90'],
  ['C# Minor, A#m', ['peak'], 'C# Minor, A#m #peak'],
  ['Two\nlines  here #x', [], 'Two\nlines  here'],
  ['Café', ['Øst'], 'Café #Øst'],
  [null, ['peak'], '#peak'],
])('the comment "%s" with the tags %j', async (comment, tags, expected) => {
  writeFileSync(FILE, Buffer.concat([tag(3, 0, frames(number, comment == null ? null : `eng\0${comment}`)), AUDIO]));
  await write({ tags });
  const written = readFileSync(FILE);
  expect(written.includes(Buffer.from(`\0eng\0${expected}`, 'latin1'))).toBe(true);
  expect(read(written).foreign.map(([id]) => id)).toContain('COMM');
});

test.each([
  ['a sound file of a different kind', Buffer.from('\0\0\0\x18ftypM4A \0\0\0\0', 'latin1')],
  ['an empty file', Buffer.alloc(0)],
])('%s with the name of an MP3 file stays as it is', async (_, bytes) => {
  writeFileSync(FILE, bytes);
  await expect(write({ tags: ['peak'] })).rejects.toThrow('server_not_mp3');
  expect(readFileSync(FILE).equals(bytes)).toBe(true);
});

test.each([
  ['too old', Buffer.concat([Buffer.from('ID3\x02\0\0', 'latin1'), safe(6), Buffer.from('TT2\0\0\0')]), /server_tag_too_old/],
  ['damaged', tag(4, 0, [...frames(safe), Buffer.from('not a frame')]), /server_tag_damaged/],
])('a tag that is %s stays as it is, with a reason', async (_, bytes, reason) => {
  writeFileSync(FILE, Buffer.concat([bytes, AUDIO]));
  await expect(write({ tags: ['peak'] })).rejects.toThrow(reason);
  expect(readFileSync(FILE).equals(Buffer.concat([bytes, AUDIO]))).toBe(true);
});

test('a file that a different program changed stays as it is', async () => {
  writeFileSync(FILE, Buffer.concat([tag(4, 0, frames(safe)), AUDIO]));
  const { before, after } = await previewMp3(FILE, { tags: ['peak'] });
  const other = Buffer.concat([tag(4, 0, frames(safe, 'eng\0other words')), AUDIO]);
  writeFileSync(FILE, other);
  await expect(replaceTag(FILE, hashOf(before), after)).rejects.toThrow('server_file_edited_meanwhile');
  expect(readFileSync(FILE).equals(other)).toBe(true);
});
