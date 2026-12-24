import { gzipSync } from 'node:zlib';
import { expect, test } from 'vitest';
import { newLink } from '../core/graph';
import { withEdit, type Part, type TrackEdit } from '../core/edits';
import type { Track } from '../core/types';
import { decisionsIn, makeHiddenTag, packHiddenTag, sameKnowledge, unpackHiddenTag } from './hiddenTag';

const GRID = { bpm: 120, period: 0.5, firstDownbeat: 0.25, confidence: 90 };
const TRACK = {
  id: 'a', file: 'a.mp3', folder: 'f', artist: 'Juno', title: 'Hold', key: '8A', energy: 7, duration: 32.5, grid: GRID, bars: 16, loud: '1111999944449999',
  sections: [{ label: 'intro', start: 0, end: 4, energy: 1, confidence: 80, nominal: false }, { label: 'drop', start: 4, end: 16, energy: 10, confidence: 90, nominal: false }],
  tags: ['peak', 'dark'], x: null, y: null, cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false,
} satisfies Track;
const EVENTS = [{ kind: 'drop', bar: 4, time: 8.25, confidence: 90 }];
const FINAL = { analyzer: '2.5.3', bars: { energy: Array(16).fill(0.5), ramp: Array(16).fill(0) } };
const LINKS = [{ ...newLink('a', 'c'), rating: 3 as const, out: 24.25, in: 0.5, note: 'on the voice' }, newLink('a', 'b')];
const make = (edit?: TrackEdit, written = '2026-12-22T10:00:00.000Z') => makeHiddenTag({ source: TRACK, final: FINAL, events: EVENTS, track: withEdit(TRACK, edit), edit, links: LINKS, phase: 'peak' }, written);

const VIRTUALDJ = { source: 'virtualdj', bpm: 120, period: 0.5, firstDownbeat: 0.75 } as const;
const PARTS: Part[] = [{ label: 'intro', start: 0, end: 8.25 }, { label: 'buildup', start: 8.25, end: 16.25 }];

test.each<[string, TrackEdit | undefined, object]>([
  ['no edit', undefined, { grid: 'analysis', sections: 'analysis' }],
  ['a beat grid', { grid: VIRTUALDJ }, { grid: 'virtualdj', sections: 'analysis' }],
  ['sections', { sections: PARTS }, { grid: 'analysis', sections: 'person' }],
  ['both', { grid: { ...VIRTUALDJ, source: 'person' }, sections: PARTS }, { grid: 'person', sections: 'person' }],
])('a different library gets the same track and links from the tag: %s', (_, edit, from) => {
  const tag = make(edit);
  const read = unpackHiddenTag(packHiddenTag(tag));
  expect(read).toEqual(tag);
  expect(read).toMatchObject({ from, phase: 'peak', tags: ['peak', 'dark'], links: [{ to: 'b' }, { to: 'c', out: 24.25, in: 0.5, rating: 3, note: 'on the voice' }] });
  const { edit: again, links } = decisionsIn(read!, 'a');
  expect(withEdit(TRACK, again ?? undefined)).toEqual(withEdit(TRACK, edit));
  expect(links).toEqual(LINKS.toReversed());
  expect(sameKnowledge(make(edit, 'later'), read)).toBe(true);
});

test('the tag has the sound of the file it is written for, and this alone needs no new write', () => {
  const tag = makeHiddenTag({ source: { ...TRACK, sound: 'aaaa' }, final: FINAL, events: EVENTS, track: TRACK, edit: undefined, links: LINKS, phase: 'peak' }, 'now');
  expect(unpackHiddenTag(packHiddenTag(tag))!.sound).toBe('aaaa');
  expect(sameKnowledge(tag, make())).toBe(true);
});

test('a tag of version 1 with a sound group stays readable, and it needs no new write', () => {
  const read = unpackHiddenTag(gzipSync(JSON.stringify({ ...make(), musicky: 1, from: undefined, links: undefined, group: 'Dark' })));
  expect(read).toMatchObject({ musicky: 3, links: [], sections: TRACK.sections });
  expect(sameKnowledge({ ...make(), links: [] }, read)).toBe(true);
  expect(decisionsIn(read!, 'a')).toEqual({ edit: null, links: [] });
});

test.each([
  ['damaged', Buffer.from('no gzip')],
  ['from a newer Musicky', gzipSync(JSON.stringify({ ...make(), musicky: 4 }))],
])('a tag that is %s is no tag', (_, data) => {
  expect(unpackHiddenTag(data)).toBeNull();
});
