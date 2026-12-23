import { expect, it } from 'vitest';
import { next, type Editing, type EditingEvent } from './editing';

const closed: Editing = { is: 'closed' };
const section: Editing = { is: 'section', section: 2, of: 'a' };
const border: Editing = { is: 'border', section: 3, bar: 40, then: closed };
const beats: Editing = { is: 'beats', seconds: 0.01, then: { is: 'grid', clicks: 'shown' } };

it.each<[string, Editing, EditingEvent, Editing]>([
  ['choose a section', closed, { type: 'open', what: { is: 'section', section: 2, of: 'a' } }, section],
  ['choose a different section', section, { type: 'open', what: { is: 'section', section: 4, of: 'a' } }, { is: 'section', section: 4, of: 'a' }],
  ['close', section, { type: 'open', what: closed }, closed],
  ['hold a border', closed, { type: 'hold', what: { is: 'border', section: 3, bar: 40 } }, border],
  ['drag it', border, { type: 'hold', what: { is: 'border', section: 3, bar: 41 } }, { ...border, bar: 41 }],
  ['drop it', border, { type: 'drop' }, closed],
  ['the frame goes to the section that moved', { ...border, then: section }, { type: 'drop' }, { is: 'section', section: 3, of: 'a' }],
  ['a cancelled drag keeps the frame', { ...border, then: section }, { type: 'cancel' }, section],
  ['the beat grid stays open after a drag of the beats', beats, { type: 'drop' }, { is: 'grid', clicks: 'shown' }],
])('%s', (_, state, event, wanted) => expect(next(state, event)).toEqual(wanted));

it.each<[string, Editing, EditingEvent]>([
  ['a drag in the same bar', border, { type: 'hold', what: { is: 'border', section: 3, bar: 40 } }],
  ['a key while the person holds something', border, { type: 'open', what: { is: 'grid', clicks: 'off' } }],
  ['a drop of nothing', section, { type: 'drop' }],
])('%s changes nothing', (_, state, event) => expect(next(state, event)).toBe(state));
