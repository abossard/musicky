import { expect, test, type Page } from '@playwright/test';
import type { TrackDetail } from '../../core/types';
import { newSession, openStep, sessionOf, step } from './work';

const rows = (page: Page) => page.getByRole('grid', { name: 'Set' }).locator('[data-id]');
const order = (page: Page) => rows(page).evaluateAll((all) => all.map((row) => (row as HTMLElement).dataset.id!));

/** Many files with a check of the sound, on a computer that can be busy, in milliseconds. */
const WRITE = 30_000;

test('draft a set, move a track, write it to the files, and take the write back', async ({ page, request }) => {
  test.slow();
  const { id } = await newSession(request, `Main path ${Date.now()}`);
  await openStep(page, id, 'build');
  await page.getByRole('slider', { name: 'Length' }).fill('30');
  await expect(page.getByText(/\d+ songs, \d+:\d\d, from \d+ songs/)).toBeVisible();
  await page.getByRole('button', { name: 'Draft a set for me' }).click();
  await page.getByRole('button', { name: 'List', exact: true }).click();
  await expect(rows(page).nth(5)).toBeVisible();

  const [first, second, ...rest] = await order(page);
  const all = rest.length + 2;
  await rows(page).first().focus();
  await page.keyboard.press('ControlOrMeta+ArrowDown');
  const moved = [second, first, ...rest];
  await expect.poll(async () => (await sessionOf(request, id)).state.set.map((s) => s.id)).toEqual(moved);
  await page.reload();
  await expect.poll(() => order(page)).toEqual(moved);

  const tagOf = async (track: string) => ((await (await request.get(`/api/tracks/${track}`)).json()) as TrackDetail).hiddenTag;
  const before = await tagOf(first);
  await step(page, 'Export').click();
  await page.getByRole('button', { name: `Write ${all} tracks` }).click();
  await page.getByRole('dialog').getByRole('button', { name: `Write ${all} tracks` }).click();
  await expect(page.getByText(new RegExp(`^${all} tracks written\\. Now open VirtualDJ`))).toBeVisible({ timeout: WRITE });
  expect(await tagOf(first)).toMatchObject({ id: first, phase: 'starter' });

  await page.getByRole('button', { name: 'Undo this write' }).first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Undo this write' }).click();
  await expect(page.getByText('Musicky put the old files back.')).toBeVisible({ timeout: WRITE });
  expect(await tagOf(first)).toEqual(before);
});

test('a click plays a track, and the keys go on to the next track and to the change into it', async ({ page, request }) => {
  const { id, step: known } = await newSession(request, 'Listen');
  const { tracks } = await (await request.get('/api/library')).json();
  const ids = tracks.slice(0, 4).map((t: { id: string }) => t.id);
  await request.post(`/api/sessions/${id}/actions`, { data: { action: { type: 'add', ids }, step: known } });
  await openStep(page, id, 'build');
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
  await expect(rows(page).nth(2).getByRole('button', { name: /^Stop the change/ })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(deck.getByRole('button', { name: 'Hear' })).toBeVisible();
});
