import { expect, it } from 'vitest';
import { next, spanOf, type Camera, type CameraEvent } from './camera';

/** 30 seconds are in view, so the playhead is 10 seconds from the left side while the picture follows it. */
const follows: Camera = { length: 30, playhead: 100, plays: true, look: { is: 'follows', slide: 0 } };
const stays: Camera = { ...follows, look: { is: 'stays', from: 80 } };
const held: Camera = { ...follows, look: { is: 'held', from: 80 } };
const silent = (camera: Camera): Camera => ({ ...camera, plays: false });
const playhead = (at: number, plays = true): CameraEvent => ({ type: 'playhead', at, plays, passed: 0.016 });

it.each<[string, Camera, CameraEvent, string, number]>([
  ['follows the sound', follows, playhead(100.02), 'follows', 90.02],
  ['stays where the person moved it', stays, playhead(100.02), 'stays', 80],
  ['goes to the playhead when the sound leaves the picture', { ...stays, playhead: 109.99 }, playhead(110.01), 'follows', 80],
  ['stays when the playhead was not in the picture', { ...stays, playhead: 200 }, playhead(200.02), 'stays', 80],
  ['goes to the playhead after a jump back', stays, playhead(95), 'follows', 80],
  ['is at the playhead at once after a long jump', stays, playhead(300), 'follows', 290],
  ['is at the playhead at once in silence', silent(stays), playhead(130, false), 'follows', 120],
  ['goes to the playhead when the sound starts', silent(stays), playhead(100), 'follows', 80],
  ['the person moves it', follows, { type: 'moved', span: [40, 60] }, 'stays', 40],
  ['a zoom keeps the place of the playhead', follows, { type: 'zoomed', length: 15 }, 'follows', 95],
  ['back to the playhead', stays, { type: 'back' }, 'follows', 80],
  ['does not move while the person holds something', held, playhead(300), 'held', 80],
  ['a gesture moves it while the person holds something', held, { type: 'moved', span: [40, 70] }, 'held', 40],
  ['holds where it is', follows, { type: 'hold' }, 'held', 90],
  ['stays after the hold', held, { type: 'letGo' }, 'stays', 80],
])('%s', (_, camera, event, is, from) => {
  const after = next(camera, event);
  expect(after.look.is).toBe(is);
  expect(spanOf(after)[0]).toBeCloseTo(from, 6);
});

it('comes back softly, and at once without motion', () => {
  const back = next(stays, { type: 'back' });
  const after = (passed: number) => spanOf(next(back, { type: 'playhead', at: 100, plays: true, passed }))[0];
  expect(after(0.1)).toBeGreaterThan(80);
  expect(after(0.1)).toBeLessThan(90);
  expect(after(Infinity)).toBe(90);
});
