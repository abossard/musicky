import { expect, type APIRequestContext, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import { join } from 'node:path';
import { linkId, newLink, type Link } from '../../core/graph';
import { said } from '../../core/said';
import { routeOf } from '../../core/session';
import type { OneAction } from '../../core/types';
import { act, clearSongs, inSet, libraryOf, newSession, openStep, personOf, sessionOf, step, test } from './work';

test.skip(({ isMobile }) => isMobile, 'The mouse and the keys of this test need a wide screen.');

const rows = (page: Page) => page.getByRole('grid', { name: 'Set' }).locator('[data-id]');
const order = (page: Page) => rows(page).evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.id!));
const linksOf = async (request: APIRequestContext) => Object.values((await personOf(request)).links);
const routeIds = async (request: APIRequestContext, id: number) => routeOf((await sessionOf(request, id)).state.set).map((s) => s.id);
const deck = (page: Page) => page.getByRole('region', { name: 'Deck' });
const places = async (page: Page) => (await deck(page).locator('.change-song small:last-child').allInnerTexts()).join(' / ');

test('draft a set, link songs, move the bars of a change, find a route, and take it back', async ({ page, request }) => {
  test.slow();
  const { id } = await newSession(request, `Route ${Date.now()}`);
  await openStep(page, id, 'build');

  // The draft follows the length and the energy line before the person takes it.
  await page.getByRole('slider', { name: 'Length' }).fill('30');
  await page.getByRole('button', { name: 'Create set' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(rows(page).nth(4)).toBeVisible();
  const drafted = await order(page);

  // The key 1 plays the change into the first way out. Enter links the songs and goes on.
  await rows(page).first().focus();
  await page.keyboard.press('ArrowDown');
  const [, first] = drafted;
  await page.keyboard.press('Digit1');
  await expect(deck(page).getByText(/^mix out at bar/).or(deck(page).getByText(/mix out at bar \d+/)).first()).toBeVisible();
  await expect(deck(page).getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await linksOf(request)).filter((l) => l.from === first).length).toBe(1);
  // Shift and a number does both in one step.
  const { to: second } = (await linksOf(request)).find((l) => l.from === first)!;
  await page.keyboard.press('Shift+Digit2');
  await expect.poll(async () => (await linksOf(request)).filter((l) => l.from === second).length).toBe(1);

  // A drag of the second song changes the bar where it starts, and the link keeps it.
  await rows(page).nth(2).getByRole('button', { name: /^Preview the transition/ }).click();
  await expect(deck(page).getByRole('button', { name: 'Stop' })).toBeVisible();
  const before = await places(page);
  const picture = (await deck(page).locator('.change-picture').boundingBox())!;
  const at = { x: picture.x + picture.width * 0.6, y: picture.y + picture.height * 0.75 };
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  await page.mouse.move(at.x - picture.width * 0.2, at.y, { steps: 8 });
  await expect.poll(() => places(page)).not.toBe(before);
  const moved = await places(page);
  await page.mouse.up();
  const now = await order(page);
  await expect.poll(async () => (await linksOf(request)).find((l) => l.from === now[1] && l.to === now[2])).toMatchObject({ bars: expect.any(Number), in: expect.any(Number) });
  await page.reload();
  await rows(page).nth(2).getByRole('button', { name: /^Preview the transition/ }).click();
  await expect.poll(() => places(page)).toBe(moved);
  await deck(page).getByRole('button', { name: 'Use automatic mix points' }).click();
  await expect.poll(() => places(page)).toBe(before);
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => places(page)).toBe(moved);
  await page.keyboard.press('Escape');

  // Each phase gets more songs, so there is more than one route. They come from a second window.
  const { set, phases } = (await sessionOf(request, id)).state;
  const free = (await libraryOf(request)).tracks.filter((t) => t.energy != null && !set.some((s) => s.id === t.id)).map((t) => t.id);
  const actions = phases.map((phase, i): OneAction => ({ type: 'add', ids: free.slice(i * 3, i * 3 + 3), phase, aside: true }));
  await act(request, id, { type: 'together', name: said('core_step_to_crate', { count: 3 * phases.length }), actions });
  // The crate tracks come into the window, and they are not tracks of the set.
  await expect(page.getByText(/^3 tracks in the crate/)).toHaveCount(phases.length);
  await inSet(page, set.length);
  await expect(page.locator('.build-count')).toContainText(`${set.length} tracks, `);

  // The route follows the energy line. One step back brings the route and the wish of before.
  const route = await routeIds(request, id);
  const stepNow = async () => (await sessionOf(request, id)).step;
  const step = await stepNow();
  await page.keyboard.press('w');
  const evening = (await page.locator('.evening canvas').boundingBox())!;
  const point = { x: evening.x + evening.width - 18, y: evening.y + evening.height * 0.4 };
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.mouse.move(point.x, evening.y + 20, { steps: 8 });
  await page.mouse.up();
  await expect.poll(stepNow).toBe(step + 1);
  expect((await sessionOf(request, id)).state.wish.energy.at(-1)).toBeGreaterThan(8);
  const followed = await routeIds(request, id);
  await page.getByRole('button', { name: 'Another plan' }).click();
  await expect.poll(stepNow).toBe(step + 2);
  const found = await routeIds(request, id);
  expect(found).not.toEqual(followed);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(found);
  // Each fast press on a point of the curve counts.
  await page.keyboard.press('w');
  const slider = page.getByRole('slider', { name: 'Energy at 0% of the set' });
  const energy = Number(await slider.inputValue());
  await slider.focus();
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowUp');
  await expect(slider).toHaveValue(String(energy + 2));
  await expect.poll(async () => (await sessionOf(request, id)).state.wish.energy[0]).toBe(energy + 2);
  // The keys Left and Right are for the slider too, not for the deck.
  for (const [key, value] of [['ArrowRight', energy + 2.5], ['ArrowLeft', energy + 2]] as const) {
    await page.keyboard.press(key);
    await expect.poll(async () => (await sessionOf(request, id)).state.wish.energy[0]).toBe(value);
  }
  const pressed = (await stepNow()) - (step + 2);
  for (let i = 0; i < pressed; i++) await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(async () => (await sessionOf(request, id)).state.wish.energy[0]).toBe(energy);

  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => routeIds(request, id)).toEqual(route);
});

test('play live: the route plays by itself, a way out comes at the next phrase, and the way can stay as the route', async ({ page, request }) => {
  test.slow();
  const { id } = await newSession(request, `Live ${Date.now()}`);
  const { tracks } = await libraryOf(request);
  const ids = tracks.slice(0, 4).map((t) => t.id);
  await act(request, id, { type: 'add', ids });
  await openStep(page, id, 'build');
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await page.getByRole('button', { name: 'Play live' }).click();
  const live = page.getByRole('region', { name: 'Live' });
  const titleOf = (track: string) => tracks.find((t) => t.id === track)!.title;
  await expect(live).toContainText(`${titleOf(ids[0])}, then ${titleOf(ids[1])}`);
  // The person wants a different song now.
  const way = page.locator('.way', { hasText: titleOf(ids[2]) }).or(page.locator('.way').nth(1)).first();
  const wanted = await way.locator('strong').innerText();
  await way.getByRole('button', { name: /^Preview/ }).click();
  await expect(live).toContainText(`then ${wanted}`);
  // The deck follows the sound in the other steps too.
  await step(page, 'Explore').click();
  await expect(page.getByRole('region', { name: 'Deck' }).getByRole('heading')).toContainText(wanted, { timeout: 60_000 });
  await step(page, 'Build').click();
  await expect(live.getByRole('listitem')).toHaveCount(2, { timeout: 60_000 });
  await live.getByRole('button', { name: 'Stop' }).click();
  await live.getByRole('button', { name: 'Save as set' }).click();
  await expect.poll(async () => (await routeIds(request, id)).map(titleOf)).toEqual([titleOf(ids[0]), wanted]);
});

/** Offers come only from the hidden tags of a different library. So the test puts them into the database of the server, as the import does. */
function offer(project: string, links: Link[]) {
  const db = new Database(join('.work/e2e', project, 'home/musicky.db'));
  db.transaction(() => {
    const put = db.prepare("INSERT INTO person (part, key, value) VALUES ('offers', ?, ?)");
    for (const link of links) put.run(linkId(link.from, link.to), JSON.stringify(link));
    db.prepare('UPDATE person_version SET version = version + 1').run();
  })();
  db.close();
}

test('answer the links from the files of a different library', async ({ page, request }, { project }) => {
  const { id } = await newSession(request, `Offers ${Date.now()}`);
  const [a, b, c, d] = clearSongs((await libraryOf(request)).tracks);
  await act(request, id, { type: 'add', ids: [a.id, b.id] });
  offer(project.name, [{ ...newLink(a.id, b.id), rating: 3, note: 'after the break' }, newLink(b.id, c.id), newLink(c.id, d.id), newLink(a.id, 'not-in-the-library')]);
  await openStep(page, id, 'build');

  await page.getByRole('button', { name: 'Set menu' }).click();
  await page.getByRole('menuitem', { name: 'Links from files: 3' }).click();
  const dialog = page.getByRole('dialog', { name: 'Links from files' });
  const answers = dialog.getByRole('listitem');
  await expect(answers).toHaveCount(3);
  await answers.first().getByRole('button', { name: /^Preview / }).click();
  await expect(answers.first().getByRole('button', { name: 'Stop' })).toBeVisible();

  // Enter answers, and the focus goes to the next row.
  await answers.first().getByRole('button', { name: /^Link / }).focus();
  await page.keyboard.press('Enter');
  await expect(answers).toHaveCount(2);
  await expect(answers.first().getByRole('button', { name: /^Link / })).toBeFocused();
  await dialog.getByRole('button', { name: 'Link all 2' }).click();
  await expect(dialog.getByText('All links reviewed.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).last().click();
  await expect(page.getByText(/^Links from files/)).toHaveCount(0);
  await expect.poll(async () => (await linksOf(request)).length).toBe(3);

  // One step back brings the two links of "Link all" as offers again.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(page.getByText('Links from files: 2')).toBeVisible();
  await page.getByRole('button', { name: 'Show', exact: true }).click();
  await dialog.getByRole('button', { name: 'Reject all' }).click();
  await expect(dialog.getByText('All links reviewed.')).toBeVisible();
  expect((await personOf(request)).offers).toEqual({ [linkId(a.id, 'not-in-the-library')]: expect.anything() });
});
