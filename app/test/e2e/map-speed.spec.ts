import { expect, type APIRequestContext, type Page } from '@playwright/test';
import type { Library } from '../../core/types';
import { libraryOf, test } from './work';

const COUNT = 10_000;
/** The full version of Chromium uses the graphics card, also without a window. */
test.use({ channel: 'chromium' });
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'One desktop browser is enough for this measurement.');

/** 10,000 tracks: the real ones again and again, each time at a place near the first one, and with 900 different covers. */
function repeat(library: Library): Library {
  let seed = 7;
  const near = (middle: number) => Math.min(1, Math.max(0, middle + ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.15));
  const tracks = Array.from({ length: COUNT }, (_, i) => {
    const track = library.tracks[i % library.tracks.length];
    return { ...track, id: `${track.id}-${i}`, title: `${track.title} ${i}`, cover: `${track.id}-${i % 900}`, x: near(track.x!), y: near(track.y!) };
  });
  return { ...library, tracks, coverage: { ...library.coverage, tracks: COUNT }, version: 'large' };
}

async function coversOf(request: APIRequestContext, library: Library): Promise<Map<string, Buffer>> {
  const pictures = await Promise.all(library.tracks.map(async ({ id, cover }) => [id, await (await request.get(`/api/tracks/${id}/cover?size=96&v=${cover}`)).body()] as const));
  return new Map(pictures);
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

test('the sound map stays fast with 10,000 tracks', async ({ page, request }, testInfo) => {
  const library = await libraryOf(request);
  const pictures = await coversOf(request, library);
  await page.route('**/api/library', (route) => route.fulfill({ json: repeat(library) }));
  let covers = 0;
  await page.route('**/cover?*', (route) => {
    covers++;
    const [, id] = /tracks\/(\w+)-\d+\/cover/.exec(route.request().url())!;
    return route.fulfill({ contentType: 'image/jpeg', body: pictures.get(id) });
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
