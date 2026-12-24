import { expect, it } from 'vitest';
import type { Layout } from './layout';
import { drawNames } from './names';

const CHARACTER = 10;
const START = 100;

/** The texts that the names strip draws for one empty phase of this width. Each character is equally wide. */
function textsOf(width: number) {
  const texts: { text: string; x: number }[] = [];
  const g = new Proxy({
    measureText: (text: string) => ({ width: text.length * CHARACTER }),
    fillText: (text: string, x: number) => texts.push({ text, x }),
  }, { get: (context, name) => Reflect.get(context, name) ?? (() => undefined), set: () => true }) as unknown as CanvasRenderingContext2D;
  const layout = { areas: [{ phase: 'release', from: START, to: START + width, songs: 0 }], bands: [] } as unknown as Layout;
  drawNames(g, { width: 1000, height: 600 }, { x: 0, y: 0, zoom: 1, upright: false }, layout, { waysInto: [0], isLinked: false });
  return texts;
}

it.each([[200, 'Release'], [78, 'Release'], [77, 'Relea…'], [70, 'Relea…'], [38, 'Re…']])('a phase that is %i pixels wide shows the name as "%s", inside its space', (width, wanted) => {
  const drawn = textsOf(width).find(({ text }) => text.startsWith('Re'))!;
  expect(drawn.text).toBe(wanted);
  expect(drawn.x + drawn.text.length * CHARACTER).toBeLessThanOrEqual(START + width);
});
