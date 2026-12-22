import { expect, test, type Page } from '@playwright/test';
import type { Library, Track } from '../../core/types';

const COUNT = 10_000;
const PICTURE = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGMQSJkPAAGmAS07mhVFAAAAAElFTkSuQmCC', 'base64');
/** The full version of Chromium uses the graphics card, also without a window. */
test.use({ channel: 'chromium' });
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'One desktop browser is enough for this measurement.');

/** 10,000 tracks in 12 clouds, the same in each run. */
function largeLibrary(): Library {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const clouds = Array.from({ length: 12 }, (_, id) => ({ id, name: `Cloud ${id + 1}`, words: [], x: 0.1 + 0.8 * random(), y: 0.1 + 0.8 * random() }));
  const tracks = Array.from({ length: COUNT }, (_, i): Track => {
    const cloud = clouds[i % clouds.length];
    const near = (middle: number) => Math.min(1, Math.max(0, middle + (random() + random() + random() - 1.5) * 0.2));
    return {
      id: `track-${i}`, file: `${i}.mp3`, folder: 'large', artist: `Artist ${i % 700}`, title: `Track ${i}`, cover: `cover-${i % 900}`, key: `${1 + (i % 12)}A`, energy: 4 + (i % 5), duration: 300,
      grid: { bpm: 120 + (i % 12), period: 0.5, firstDownbeat: 0, confidence: 99 }, bars: 100, sections: [{ label: 'drop', start: 32, end: 100, energy: 10, confidence: 90, nominal: false }],
      loud: '5'.repeat(100), x: near(cloud.x), y: near(cloud.y), group: cloud.id, tags: [], cues: 0, inVirtualDj: false, answers: 0, sources: [], missing: false,
    };
  });
  const coverage = { tracks: COUNT, missing: 0, candidates: {}, withKey: COUNT, withEnergy: COUNT, inVirtualDj: 0, withAnswers: 0, withWave: 0 };
  return { tracks, groups: clouds.map(({ id, name, words }) => ({ id, name, words })), coverage, version: 'large' };
}

/** Records the time between frames while `work` runs. */
async function framesDuring(page: Page, work: () => Promise<unknown>): Promise<number[]> {
  await page.evaluate(() => {
    const times: number[] = [];
    const tick = (now: number) => {
      times.push(now);
      if ((window as unknown as { frameTimes: number[] }).frameTimes === times) requestAnimationFrame(tick);
    };
    Object.assign(window, { frameTimes: times });
    requestAnimationFrame(tick);
  });
  await work();
  const times = await page.evaluate(() => (window as unknown as { frameTimes: number[] }).frameTimes);
  return times.slice(1).map((time, i) => time - times[i]).sort((a, b) => a - b);
}

test('the sound map stays fast with 10,000 tracks', async ({ page }, testInfo) => {
  await page.route('**/api/library', (route) => route.fulfill({ json: largeLibrary() }));
  let covers = 0;
  await page.route('**/cover?*', (route) => {
    covers++;
    return route.fulfill({ contentType: 'image/png', body: PICTURE });
  });
  await page.goto('/#explore');
  await expect(page.getByText('10000 tracks').last()).toBeVisible();
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension('WEBGL_debug_renderer_info');
    return info ? String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)) : 'none';
  });
  test.skip(/none|SwiftShader|llvmpipe/i.test(renderer), `There is no graphics card: ${renderer}`);

  // The first press starts the sound output of the computer. That is not a part of this measurement.
  await page.getByRole('button', { name: 'Show the full map' }).click();
  const box = (await page.getByRole('img', { name: /Sound map/ }).boundingBox())!;
  const middle = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(middle.x, middle.y);
  const cdp = await page.context().newCDPSession(page);
  const pinch = (scaleFactor: number) => cdp.send('Input.synthesizePinchGesture', { ...middle, scaleFactor, relativeSpeed: 600, gestureSourceType: 'mouse' });
  const gestures: Record<string, () => Promise<unknown>> = {
    'two fingers and drag': async () => {
      for (let i = 0; i < 40; i++) await page.mouse.wheel(0, i < 30 ? -40 : 40);
      await page.mouse.down();
      for (let i = 0; i < 80; i++) await page.mouse.move(middle.x + 200 * Math.sin(i / 9), middle.y + 120 * Math.cos(i / 7));
      await page.mouse.up();
    },
    pinch: async () => {
      await pinch(6);
      await pinch(0.3);
      await pinch(4);
    },
    'drag and pinch near, with covers': async () => {
      await page.mouse.down();
      for (let i = 0; i < 80; i++) await page.mouse.move(middle.x + 200 * Math.sin(i / 9), middle.y + 120 * Math.cos(i / 7));
      await page.mouse.up();
      await pinch(0.6);
      await pinch(1.8);
    },
  };
  for (const [name, work] of Object.entries(gestures)) {
    if (name.includes('covers')) {
      await pinch(3);
      await expect.poll(() => covers, { message: 'covers in view' }).toBeGreaterThan(50);
    }
    const frames = await framesDuring(page, work);
    const at = (share: number) => frames[Math.floor(share * (frames.length - 1))];
    const report = `${name}: ${frames.length} frames, median ${at(0.5).toFixed(1)} ms, 95% below ${at(0.95).toFixed(1)} ms, longest ${at(1).toFixed(1)} ms, ${renderer}`;
    console.log(report);
    testInfo.annotations.push({ type: 'speed', description: report });
    expect(at(0.5)).toBeLessThan(18);
    expect(at(0.95)).toBeLessThan(34);
  }
});
