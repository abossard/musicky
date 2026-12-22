import { expect, type CDPSession, type Page } from '@playwright/test';
import type { Library } from '../../core/types';
import { toScreen, WHOLE } from '../../web/views/explore/camera';
import { clearSongs, libraryOf, test } from './work';

test.use({ hasTouch: true });
test.skip(({ browserName, isMobile }) => browserName !== 'chromium' || isMobile, 'Only Chromium can make these gestures in a test.');

const pageZoom = (page: Page) => page.evaluate(() => visualViewport!.scale);
/** A pinch on the touchpad, or with two fingers on the screen. */
const pinch = (cdp: CDPSession, at: { x: number; y: number }, scaleFactor: number, device: 'touchpad' | 'touch') =>
  cdp.send('Input.synthesizePinchGesture', { ...at, scaleFactor, gestureSourceType: device === 'touch' ? 'touch' : 'mouse' });

for (const device of ['touchpad', 'touch'] as const) {
  test(`the map moves and zooms around the fingers: ${device}`, async ({ page, request, context }) => {
    const { tracks } = await libraryOf(request);
    await page.goto('/#explore');
    const map = page.getByRole('img', { name: /Sound map/ });
    const box = (await map.boundingBox())!;
    const cdp = await context.newCDPSession(page);
    const onMap = (track: Library['tracks'][number]) => {
      const { x, y } = toScreen(WHOLE, box, { x: track.x!, y: track.y! });
      return { x: box.x + x, y: box.y + y };
    };
    const track = tracks.find((t) => t.x! > 0.25 && t.x! < 0.75 && tracks.every((o) => o === t || Math.hypot(o.x! - t.x!, o.y! - t.y!) > 0.06))!;
    const at = onMap(track);
    const isUnder = async (x: number, y: number) => {
      await page.mouse.move(x + 1, y);
      await page.mouse.move(x, y);
      await expect(page.locator('.hover-card')).toContainText(track.title);
    };
    await isUnder(at.x, at.y);
    // On a touch screen, no pointer keeps the card beside the dot open.
    if (device === 'touch') await page.mouse.move(box.x + 5, box.y + box.height - 5);
    await pinch(cdp, at, 2.5, device);
    await isUnder(at.x, at.y);

    if (device === 'touchpad') await page.mouse.wheel(-90, -40);
    else {
      const fingers = (dx: number, dy: number) => [-60, 60].map((side) => ({ x: at.x + side + dx, y: at.y + dy }));
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(0, 0) });
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(i * 15, (i * 40) / 6) });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    }
    await isUnder(at.x + 90, at.y + 40);
    expect(await pageZoom(page)).toBe(1);
  });
}

test('the detail in the deck moves and zooms without a jump of the sound, a tap plays from there, and a finger moves the playhead on the full track', async ({ page, request, context }) => {
  const [{ title }] = clearSongs((await libraryOf(request)).tracks);
  await page.goto('/#explore');
  const stop = page.getByRole('button', { name: 'Stop', exact: true });
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  await page.locator('.result').filter({ hasText: title }).click();
  await stop.click();
  const cdp = await context.newCDPSession(page);
  const picture = page.getByRole('slider', { name: 'Place in the track' });
  const box = (await picture.boundingBox())!;
  const names = 58;
  const width = box.width - names;
  /** A share of the detail. The playhead is at a third of it. */
  const at = (share: number) => ({ x: box.x + names + width * share, y: box.y + 70 });
  const bar = async () => Number(await picture.getAttribute('aria-valuenow'));
  const tap = async (share: number) => {
    await page.mouse.click(at(share).x, at(share).y);
    await page.waitForTimeout(400);
    return bar();
  };
  const start = await bar();

  // 16 bars are in view, so a quarter of the width is 4 bars.
  await page.mouse.move(at(0.5).x, at(0.5).y);
  await page.mouse.wheel(width / 4, 1);
  await page.waitForTimeout(100);
  expect(await bar()).toBe(start);
  expect(Math.abs((await tap(1 / 3)) - start - 4)).toBeLessThanOrEqual(1);
  await stop.click();

  const stopped = await bar();
  await pinch(cdp, at(0.5), 4, 'touchpad');
  expect(await bar()).toBe(stopped);
  expect((await tap(0.75)) - stopped).toBeLessThanOrEqual(5);
  await stop.click();

  const finger = (share: number) => ({ x: box.x + names + width * share, y: box.y + box.height - 10 });
  const all = Number(await picture.getAttribute('aria-valuemax'));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [finger(0.2)] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [finger(0.2 + i / 10)] });
  await expect.poll(async () => Math.abs((await bar()) / all - 0.8)).toBeLessThan(0.05);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(stop).toBeVisible();
  expect(await pageZoom(page)).toBe(1);
});

test.describe('outside of the map', () => {
  for (const [place, selector] of [['the deck', '.wave'], ['the list', '.result'], ['the header', 'header']] as const)
    test(`a pinch on ${place} does not zoom the page`, async ({ page, context }) => {
      await page.goto('/#explore');
      const box = (await page.locator(selector).first().boundingBox())!;
      const cdp = await context.newCDPSession(page);
      for (const device of ['touchpad', 'touch'] as const) await pinch(cdp, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, 2, device);
      expect(await pageZoom(page)).toBe(1);
    });
});
