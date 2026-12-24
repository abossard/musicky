import { expect, type Page } from '@playwright/test';
import { act, libraryOf, newSession, openStep, sessionOf, test } from './work';

const rows = (page: Page) => page.getByRole('grid', { name: 'Set' }).locator('[data-id]');
const order = (page: Page) => rows(page).evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.id!));

test('draft a set and move a track with a key, also on a small screen, and the order stays', async ({ page, request }) => {
  const { id } = await newSession(request, `Draft ${Date.now()}`);
  await openStep(page, id, 'build');
  const length = page.getByRole('slider', { name: 'Length' });
  // A click gives the slider the focus, so the arrow keys move it.
  await length.click();
  const minutes = Number(await length.inputValue());
  await page.keyboard.press('ArrowRight');
  await expect(length).toHaveValue(String(minutes + 5));
  await length.fill('30');
  await expect(page.getByText(/\d+ tracks, \d+:\d\d, from \d+ tracks/)).toBeVisible();
  await page.getByRole('button', { name: 'Create set' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(rows(page).nth(4)).toBeVisible();

  const [first, second, ...rest] = await order(page);
  await rows(page).first().focus();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  const moved = [second, first, ...rest];
  await expect.poll(async () => (await sessionOf(request, id)).state.set.map((s) => s.id)).toEqual(moved);
  // The first Backspace counts, also after a key of the tag pad.
  await page.goto('/#explore');
  await page.keyboard.press('t');
  await page.keyboard.press('q');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.goto('/#build');
  await rows(page).last().click();
  await page.keyboard.press('Backspace');
  await expect.poll(async () => (await sessionOf(request, id)).state.set.map((s) => s.id)).toEqual(moved.slice(0, -1));
  await page.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => order(page)).toEqual(moved);

  // A key changes nothing behind a window.
  await page.getByRole('button', { name: 'Help and keys' }).click();
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect.poll(() => order(page)).toEqual(moved);
  await request.post(`/api/sessions/${id}/snapshots`, { data: { name: 'x'.repeat(200) } });
  await page.reload();
  await expect.poll(() => order(page)).toEqual(moved);

  // A long name of a snapshot does not go outside its window.
  await page.getByRole('button', { name: /^Snapshots/ }).click();
  await page.getByRole('button', { name: /^Compare x/ }).click();
  await expect.poll(() => page.locator('dialog[open]').evaluate((window) => window.scrollWidth - window.clientWidth)).toBe(0);
});

test('collected songs go into all phases with one click, a click plays a track, and the keys go on to the next track and to the change into it', async ({ page, request }) => {
  const { id } = await newSession(request, 'Listen');
  const ids = (await libraryOf(request)).tracks.slice(0, 6).map((t) => t.id);
  await act(request, id, { type: 'add', ids });
  await openStep(page, id, 'build');
  await page.getByRole('button', { name: 'Arrange set' }).click();
  await expect.poll(async () => new Set((await sessionOf(request, id)).state.set.map((s) => s.phase)).size).toBe(5);
  await expect(page.getByRole('button', { name: 'Arrange set' })).toHaveCount(0);
  await page.getByRole('button', { name: 'List', exact: true }).click();
  const deck = page.getByRole('region', { name: 'Deck' });
  const titleOf = (place: number) => rows(page).nth(place).locator('.set-name strong').innerText();

  await rows(page).nth(1).locator('.set-name').click();
  await expect(deck.getByRole('button', { name: 'Stop' })).toBeVisible();
  await expect(deck.getByRole('heading')).toHaveText(await titleOf(1));
  await page.keyboard.press('ArrowDown');
  await expect(deck.getByRole('heading')).toHaveText(await titleOf(2));
  await expect(deck.getByRole('button', { name: 'Stop' })).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(rows(page).nth(2).getByRole('button', { name: /^Stop the transition/ })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(deck.getByRole('button', { name: 'Preview' })).toBeVisible();
});
