import { expect, test } from 'vitest';
import type { Label, Section } from '../core/types';
import { cuesOf, findSongs, listOf, newSong, pathsInList, replaceSongs, sectionCues, withCues, type Cue } from './virtualdjXml';

const GRID = { bpm: 120, period: 0.5, firstDownbeat: 0.25, confidence: null };
const sections = (labels: Label[]): Section[] => labels.map((label, i) => ({ label, start: i * 8, end: i * 8 + 8, energy: 5, confidence: null, nominal: false }));

test.each<[string, Label[], string[]]>([
  ['a short track gets all sections', ['intro', 'buildup', 'drop', 'breakdown', 'drop', 'outro'], ['Intro', 'Buildup 1', 'Drop 1', 'Breakdown 1', 'Drop 2', 'Outro']],
  [
    'a long track gets the drops and the breakdowns first, with the numbers of the whole track',
    ['intro', 'breakdown', 'buildup', 'drop', 'breakdown', 'buildup', 'drop', 'breakdown', 'buildup', 'drop', 'outro'],
    ['Breakdown 1', 'Buildup 1', 'Drop 1', 'Breakdown 2', 'Buildup 2', 'Drop 2', 'Breakdown 3', 'Drop 3'],
  ],
])('%s', (_, labels, names) => {
  expect(sectionCues(GRID, sections(labels)).map((c) => c.name)).toEqual(names);
});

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
  expect(withCues(OPEN + before + CLOSE, wanted, ours)).toBe(OPEN + after + CLOSE);
});

test('a new song goes to the end of the collection, and the list reads all songs from it', () => {
  const database = `<?xml version="1.0" encoding="UTF-8"?>\r\n<VirtualDJ_Database Version="2023">\r\n ${OPEN}${GRID_MARK}${CLOSE}   \r\n</VirtualDJ_Database>\r\n`;
  const text = withCues(newSong({ path: '/m/"new"\u0007 <1>.mp3', artist: 'Zoë & Al', title: "Don't", duration: 200.5, size: 99 }, 1766000000), [DROP], []);
  const next = replaceSongs(database, [], [text]);
  expect(next.replace(` ${text}\r\n`, '')).toBe(database);
  const songs = findSongs(next);
  expect(songs.map((s) => s.path)).toEqual(['/m/a & b.mp3', '/m/"new"  <1>.mp3']);
  expect(cuesOf(next.slice(songs[1].from, songs[1].to))).toEqual([{ name: 'Drop 1', time: 16.25, number: 1 }]);

  const list = listOf(songs.map((s) => next.slice(s.from, s.to)));
  expect(pathsInList(list)).toEqual(songs.map((s) => s.path));
  expect(list).toContain('\t<song path="/m/a &amp; b.mp3" size="10" songlength="61.0" key="Am" artist="A &lt;3" title="It&apos;s &gt; all" idx="0" />\r\n');
});
