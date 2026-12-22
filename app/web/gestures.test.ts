import { describe, expect, it } from 'vitest';
import { isMouseWheel, readFingers, readWheel } from './gestures';

const wheel = (change: Partial<WheelEvent>) => ({ deltaX: 0, deltaY: 0, deltaMode: 0, ctrlKey: false, metaKey: false, shiftKey: false, ...change });

describe('readWheel', () => {
  it.each([
    ['two fingers on a touchpad move the view', { deltaX: 3.5, deltaY: -12 }, { dx: -3.5, dy: 12, zoom: 'same' }],
    ['two fingers straight down move the view', { deltaY: 4 }, { dx: 0, dy: -4, zoom: 'same' }],
    ['a pinch apart makes the view larger', { deltaY: -8, ctrlKey: true }, { dx: 0, dy: 0, zoom: 'larger' }],
    ['a pinch together makes the view smaller', { deltaY: 8, ctrlKey: true }, { dx: 0, dy: 0, zoom: 'smaller' }],
    ['a mouse wheel zooms', { deltaY: -120 }, { dx: 0, dy: 0, zoom: 'larger' }],
    ['a mouse wheel that counts lines zooms', { deltaY: 3, deltaMode: 1 }, { dx: 0, dy: 0, zoom: 'smaller' }],
    ['Shift and a mouse wheel move sideways', { deltaY: 120, shiftKey: true }, { dx: -120, dy: 0, zoom: 'same' }],
  ] as const)('%s', (_, input, wanted) => {
    const { dx, dy, zoom } = readWheel(wheel(input));
    expect([dx + 0, dy + 0]).toEqual([wanted.dx, wanted.dy]);
    expect(zoom > 1 ? 'larger' : zoom < 1 ? 'smaller' : 'same').toBe(wanted.zoom);
  });

  it('knows a mouse wheel from a touchpad', () => {
    expect([wheel({ deltaY: 120 }), wheel({ deltaY: 2 }), wheel({ deltaY: 130.5 }), wheel({ deltaX: 4, deltaY: 140 })].map(isMouseWheel)).toEqual([true, false, false, false]);
  });
});

describe('readFingers', () => {
  it.each([
    ['one finger moves', [[10, 10]], [[15, 8]], { dx: 5, dy: -2, zoom: 1, at: { x: 15, y: 8 } }],
    ['two fingers move together', [[0, 0], [10, 0]], [[5, 5], [15, 5]], { dx: 5, dy: 5, zoom: 1, at: { x: 10, y: 5 } }],
    ['two fingers go apart', [[0, 0], [10, 0]], [[-5, 0], [15, 0]], { dx: 0, dy: 0, zoom: 2, at: { x: 5, y: 0 } }],
  ])('%s', (_, before, after, wanted) => {
    const points = (list: number[][]) => list.map(([x, y]) => ({ x, y }));
    expect(readFingers(points(before), points(after))).toEqual(wanted);
  });
});
