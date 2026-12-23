import { expect, it } from 'vitest';
import { said } from '../../../core/said';
import type { ExportPlan, ExportTargets, TrackChange } from '../../../core/types';
import { describePlan, describeWrite, inReadingOrder, summarize } from './changes';

const ALL: ExportTargets = { hidden: true, visible: true, cues: true, list: true };
const change = (id: string, part: Partial<TrackChange>): TrackChange => ({ id, file: `${id}.mp3`, mp3: ['#peak'], virtualDj: [said('server_position', { position: 1 })], blocked: null, upToDate: false, ...part });
const DONE = { mp3: [], virtualDj: [], upToDate: true };
const plan = (changes: TrackChange[], virtualDj: ExportPlan['virtualDj'] = 'closed', outside: TrackChange[] = []): ExportPlan => ({ changes, outside, list: 'Friday', more: null, virtualDj });

it('shows the problems first, with the place in the set', () => {
  const rows = inReadingOrder([change('done', DONE), change('ready', {}), change('gone', { blocked: 'The file is not at its place.' })]);
  expect(rows.map((r) => `${r.place} ${r.change.id} ${r.state}`)).toEqual(['3 gone blocked', '2 ready ready', '1 done current']);
});

it.each([
  ['files and VirtualDJ', [change('a', {}), change('b', { virtualDj: [] }), change('c', DONE)], '2 tracks ready and 1 up to date', '2 MP3 files and your VirtualDJ collection'],
  ['only files', [change('a', { virtualDj: [] }), change('b', { blocked: 'gone' })], '1 track ready and 1 blocked', '1 MP3 file'],
  ['only VirtualDJ', [change('a', { mp3: [] })], '1 track ready', 'your VirtualDJ collection'],
  ['also songs that are not in the set', [], '1 track ready', '1 MP3 file', [change('a', { virtualDj: [] })]],
])('names everything that changes: %s', (_, changes, summary, places, outside?: TrackChange[]) => {
  const s = summarize(plan(changes, 'closed', outside), ALL);
  expect(describePlan(s)).toBe(summary);
  expect(describeWrite(s)).toContain(`changes ${places}.`);
});

it.each([
  ['the cues are on', { cues: true, list: false }, [change('a', {})], 'open', true],
  ['only the beat grids are on', { cues: false, list: false, grids: true }, [change('a', {})], 'open', true],
  ['only the MP3 files are on', { cues: false, list: false }, [change('a', {})], 'open', false],
  ['there is nothing to write', { cues: true, list: true }, [change('a', DONE)], 'open', false],
  ['it is not on this computer', { cues: true, list: true }, [change('a', {})], 'absent', false],
] as const)('waits for an open VirtualDJ when %s: %#', (_, targets, changes, virtualDj, waits) => {
  expect(summarize(plan([...changes], virtualDj), { ...ALL, ...targets }).waitsForVirtualDj).toBe(waits);
});
