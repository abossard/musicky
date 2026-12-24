import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { graphOf } from '../../core/graph';
import { routeOf } from '../../core/session';
import type { SetItem, Track, TrackId } from '../../core/types';
import { curveBetween, fullView, pointOn, roomIn, toScreen, type Camera } from '../../web/views/build/river/camera';
import { contentOf } from '../../web/views/build/river/content';
import { layoutRiver, type Layout } from '../../web/views/build/river/layout';
import { act, libraryOf, newSession, openStep, personOf, sessionOf, test } from './work';

test.use({ hasTouch: true });

const PHASES = ['starter', 'buildup', 'peak', 'release', 'feature'];

/** Opens a set with two songs in the starter, two in the peak, one in the release, and one aside in the peak. */
async function openRiver(page: Page, request: APIRequestContext, name: string, upright = false) {
  const { tracks } = await libraryOf(request);
  const songs = tracks.filter((t) => t.energy != null && t.key && !t.missing).toSorted((a, b) => a.energy! - b.energy! || a.id.localeCompare(b.id));
  const picked = [0, 1, 0.6, 0.7, 0.4, 0.99].map((part) => songs[part >= 0.99 ? songs.length - (part === 1 ? 2 : 1) : part === 0 ? 0 : Math.floor(part * songs.length)]);
  const set: SetItem[] = [['starter', 0], ['starter', 4], ['peak', 2], ['peak', 3], ['release', 1]].map(([phase, i]) => ({ id: picked[i as number].id, phase: phase as string }));
  set.splice(4, 0, { id: picked[5].id, phase: 'peak', aside: true });
  const { id } = await newSession(request, name);
  await act(request, id, { type: 'replaceSet', set });
  await openStep(page, id, 'build');
  await page.getByRole('button', { name: 'Flow', exact: true }).click();
  const river = page.getByRole('img', { name: /^Flow with 6 tracks/ });
  await expect(river).toBeVisible();
  await page.waitForTimeout(400);
  return { session: id, set, ...(await pictureOf(page, set, new Map(tracks.map((t) => [t.id, t])), upright)) };
}

/** Where the songs are on the screen, from the same calculation as the picture. On a phone, the river is upright. */
async function pictureOf(page: Page, set: SetItem[], tracks: Map<TrackId, Track>, upright: boolean) {
  const boxOf = async () => (await page.getByRole('img', { name: /^Flow/ }).boundingBox())!;
  let box = await boxOf();
  const layout: Layout = layoutRiver(contentOf({ phases: PHASES, set, tracks, graph: graphOf([], []) }).map, roomIn(box, upright));
  let camera: Camera = fullView(layout, box, upright);
  const onPage = (p: { x: number; y: number }) => ({ x: box.x + p.x, y: box.y + p.y });
  const place = (id: TrackId) => layout.places.get(id)!;
  return {
    /** Show the full river beside the panel that is open now. */
    async showAll() {
      await page.keyboard.press('f');
      await page.waitForTimeout(600);
      box = await boxOf();
      camera = fullView(layout, box, upright);
    },
    songAt: (id: TrackId) => onPage(toScreen(camera, place(id))),
    stepAt: (from: TrackId, to: TrackId) => onPage(pointOn(curveBetween(camera, place(from), place(to)), 0.5)),
    /** A free place near the lower edge of a phase. */
    waterIn: (phase: string) => {
      const area = layout.areas.find((a) => a.phase === phase)!;
      return { x: onPage(toScreen(camera, { t: (area.from + area.to) / 2, e: 0 })).x, y: box.y + box.height - 14 };
    },
  };
}

type At = { x: number; y: number };
/** With a mouse, a drag starts at once. A finger rests on the song first. */
const HANDS = {
  mouse: async (page: Page, from: At, to: At, before: () => Promise<void>) => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 12 });
    await before();
    await page.mouse.up();
  },
  finger: async (page: Page, from: At, to: At, before: () => Promise<void>) => {
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: string, at?: At) => cdp.send('Input.dispatchTouchEvent', { type: type as 'touchStart', touchPoints: at ? [at] : [] });
    await touch('touchStart', from);
    await page.waitForTimeout(450);
    for (let i = 1; i <= 12; i++) await touch('touchMove', { x: from.x + ((to.x - from.x) * i) / 12, y: from.y + ((to.y - from.y) * i) / 12 });
    await before();
    await touch('touchEnd');
  },
};

for (const hand of ['mouse', 'finger'] as const) {
  test(`a drag of a song near a song shows the match and links them, and undo takes the link back: ${hand}`, async ({ page, request, browserName, isMobile }) => {
    test.skip(hand === 'finger' && browserName !== 'chromium', 'Only Chromium can hold a finger on the screen in a test.');
    test.skip(hand === 'mouse' && isMobile, 'A phone has no mouse.');
    const { set, songAt } = await openRiver(page, request, `Link with the ${hand}`, isMobile);
    // On a phone, the start of the evening is in view.
    const [from, to] = [set[0].id, set[isMobile ? 1 : 2].id];
    const links = async () => Object.keys((await personOf(request)).links);
    const target = songAt(to);
    // The magnet of the song catches the hand beside the cover.
    await HANDS[hand](page, songAt(from), { x: target.x - 38, y: target.y }, async () => {
      await expect(page.getByText('Release to link.')).toBeVisible();
      await expect(page.locator('.river-tag')).toContainText(/key/);
    });
    await expect.poll(links).toContain(`${from}>${to}`);
    await expect(page.getByRole('img', { name: 'Flow with 6 tracks and 1 link.' })).toBeVisible();
    await page.getByRole('button', { name: /^Undo/ }).click();
    await expect.poll(links).not.toContain(`${from}>${to}`);
  });
}

test('a song moves in time with a drag, and a pull of the route to a song puts it on the route', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'The full river must be in view.');
  const { session, set, songAt, stepAt, waterIn } = await openRiver(page, request, 'Move and pull');
  const order = async () => routeOf((await sessionOf(request, session)).state.set).map((s) => `${s.phase} ${s.id}`);
  const [first, second, third, fourth, aside, last] = set.map((s) => s.id);

  await HANDS.mouse(page, stepAt(third, fourth), songAt(aside), () => expect(page.getByText(/^Move .+ here\.$/)).toBeVisible());
  const pulled = [`starter ${first}`, `starter ${second}`, `peak ${third}`, `peak ${aside}`, `peak ${fourth}`, `release ${last}`];
  await expect.poll(order).toEqual(pulled);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(order).toEqual(pulled.filter((song) => !song.endsWith(aside)));
  await page.waitForTimeout(500);

  await HANDS.mouse(page, songAt(first), waterIn('feature'), () => expect(page.getByText('Feature, at the start')).toBeVisible());
  await expect.poll(order).toEqual([`starter ${second}`, `peak ${third}`, `peak ${fourth}`, `release ${last}`, `feature ${first}`]);
});

test('a different song in focus ends an older choice, so Delete removes only this song', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'Keys.');
  const { session, set, songAt } = await openRiver(page, request, 'Choice');
  const [first, second, third] = set.map((s) => songAt(s.id));
  await page.keyboard.down('Shift');
  await page.mouse.click(first.x, first.y);
  await page.mouse.click(second.x, second.y);
  await page.keyboard.up('Shift');
  await page.mouse.click(third.x, third.y);
  await page.keyboard.press('Delete');
  const left = set.filter((_, i) => i !== 2).map((s) => s.id);
  const now = async () => (await sessionOf(request, session)).state.set.map((s) => s.id);
  await expect.poll(now).toEqual(left);
  // The older choice does not come back when nothing is in focus.
  await page.keyboard.press('Escape');
  await page.keyboard.press('Delete');
  await page.waitForTimeout(500);
  expect(await now()).toEqual(left);
});

test('the keys go along the links, link the song under the pointer, and find the dead ends', async ({ page, request, isMobile }) => {
  test.skip(isMobile, 'Keys.');
  const { set, songAt, showAll } = await openRiver(page, request, 'Keys');
  const { tracks } = await libraryOf(request);
  const title = (id: TrackId) => tracks.find((t) => t.id === id)!.title.replace(/\s*[([].*$/, '');
  const said = page.locator('.river-said');
  await page.keyboard.press('ArrowRight');
  await expect(said).toContainText(`${title(set[0].id)}:`);
  await page.keyboard.press('ArrowRight');
  await expect(said).toContainText(`${title(set[1].id)}:`);
  await page.keyboard.press('Escape');
  await expect(said).toBeEmpty();
  // Without a link, each song before the last phase is a dead end.
  await page.keyboard.press('d');
  await expect(said).toContainText(`${title(set[0].id)}:`);
  await showAll();
  const { x, y } = songAt(set[1].id);
  await page.mouse.move(x, y);
  await page.keyboard.press('l');
  await expect(page.getByRole('img', { name: 'Flow with 6 tracks and 1 link.' })).toBeVisible();
  await page.keyboard.press('ControlOrMeta+z');
});
