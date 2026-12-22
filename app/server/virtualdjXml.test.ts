import { expect, test } from 'vitest';
import { changeSong, factsOf, findSongs, listOf, newSong, pathsInList, replaceSongs, type Cue } from './virtualdjXml';

const poi = (name: string, time: string, number: number) => `  <Poi Name="${name}" Pos="${time}" Num="${number}" Color="4291559424" Type="cue" />\r\n`;
const OPEN = '<Song FilePath="/m/a &amp; b.mp3" FileSize="10" Flag="1">\r\n  <Tags Author="A &lt;3" Title="It&apos;s &gt; all" Key="Am" Flag="1" />\r\n  <Infos SongLength="61.04" />\r\n';
const GRID_MARK = '  <Poi Pos="0.25" Type="beatgrid" />\r\n';
const CLOSE = ' </Song>';
const DROP: Cue = { name: 'Drop 1', time: 16.25, color: 0x3987e5 };
const MOVED = { ...DROP, time: 20.25 };
const written = (time: string, number: number) => `  <Poi Name="Drop 1" Pos="${time}" Num="${number}" Color="4281960421" Type="cue" />\r\n`;

test.each<[string, string, Cue[], Cue[], string]>([
  ['after the cues of the person', poi('Cue 1', '1.5', 1) + poi('Mine', '3', 4) + GRID_MARK, [DROP], [], poi('Cue 1', '1.5', 1) + poi('Mine', '3', 4) + written('16.250000', 5) + GRID_MARK],
  ['before the other marks when there are no cues', GRID_MARK, [DROP], [], written('16.250000', 1) + GRID_MARK],
  ['in a song without marks', '  <Comment>1\n2</Comment>\r\n', [DROP], [], '  <Comment>1\n2</Comment>\r\n' + written('16.250000', 1)],
  ['in the place of the old cues of Musicky', poi('Cue 1', '1.5', 1) + written('16.2500', 2) + GRID_MARK, [MOVED], [DROP], poi('Cue 1', '1.5', 1) + written('20.250000', 2) + GRID_MARK],
  ['and a cue that the person moved stays', poi('Cue 1', '1.5', 1) + written('17.9', 2), [DROP], [DROP], poi('Cue 1', '1.5', 1) + written('17.9', 2) + written('16.250000', 3)],
  ['but nothing changes when the cues are there already', poi('Cue 1', '1.5', 1) + written('16.2499', 2), [DROP], [DROP], poi('Cue 1', '1.5', 1) + written('16.2499', 2)],
])('the section cues go %s', (_, before, wanted, ours, after) => {
  expect(changeSong(OPEN + before + CLOSE, { cues: { wanted, ours } })).toBe(OPEN + after + CLOSE);
});

const SCAN = '  <Scan Version="801" Bpm="0.50" Phase="8.25" AltBpm="0.750" Key="Am" Flag="32768" />\r\n';
const FLUID = SCAN.replace(' />', ' BeatGrid="9482[0.02:2,0.50841][1.04:6]" />');
test.each<[string, string, string]>([
  ['in both places', SCAN + poi('Cue 1', '1.5', 1) + GRID_MARK, SCAN.replace('0.50', '0.480000').replace('8.25', '8.750000') + poi('Cue 1', '1.5', 1) + GRID_MARK.replace('0.25', '8.750000')],
  ['in a mark without a position', SCAN + GRID_MARK.replace(' Pos="0.25"', ''), SCAN.replace('0.50', '0.480000').replace('8.25', '8.750000') + GRID_MARK.replace('0.25', '8.750000')],
  ['but not when it follows a tempo that changes', FLUID + GRID_MARK, FLUID + GRID_MARK],
  ['but not in a song without a beat grid', '', ''],
])('the beat grid changes %s', (_, before, after) => {
  expect(changeSong(OPEN + before + CLOSE, { grid: { period: 0.48, phase: 8.75 } })).toBe(OPEN + after + CLOSE);
});

test('a new song goes to the end of the collection, and the list reads all songs from it', () => {
  const database = `<?xml version="1.0" encoding="UTF-8"?>\r\n<VirtualDJ_Database Version="2023">\r\n ${OPEN}${GRID_MARK}${CLOSE}   \r\n</VirtualDJ_Database>\r\n`;
  const text = changeSong(newSong({ path: '/m/"new"\u0007 <1>.mp3', artist: 'Zoë & Al', title: "Don't", duration: 200.5, size: 99 }, 1766000000), { cues: { wanted: [DROP], ours: [] } });
  const next = replaceSongs(database, [], [text]);
  expect(next.replace(` ${text}\r\n`, '')).toBe(database);
  const songs = findSongs(next);
  expect(songs.map((s) => s.path)).toEqual(['/m/a & b.mp3', '/m/"new"  <1>.mp3']);
  expect(factsOf(next.slice(songs[1].from, songs[1].to))).toEqual({ key: null, cues: [{ ...DROP, number: 1 }], grid: null });

  const list = listOf(songs.map((s) => next.slice(s.from, s.to)));
  expect(pathsInList(list)).toEqual(songs.map((s) => s.path));
  expect(list).toContain('\t<song path="/m/a &amp; b.mp3" size="10" songlength="61.0" key="Am" artist="A &lt;3" title="It&apos;s &gt; all" idx="0" />\r\n');
});
