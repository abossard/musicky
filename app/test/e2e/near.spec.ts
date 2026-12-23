import { expect, type Page } from '@playwright/test';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { withoutCopies } from '../../core/songs';
import type { Library } from '../../core/types';
import { act, libraryOf, newSession, openStep, personOf, step, test } from './work';

/* The near list, and the words from VirtualDJ. */

let session: number;

test.beforeEach(async ({ page, request }) => {
  session = (await newSession(request, 'Near test')).id;
  await openStep(page, session, 'explore');
});

/** A file of the copy of the library that the server of this project reads. */
const serverFile = (name: string) => join(import.meta.dirname, '../../../.work/e2e', test.info().project.name, name);
const rows = (page: Page) => page.getByRole('listbox', { name: 'Tracks' }).getByRole('option');
const order = (page: Page) => page.getByLabel('Sort', { exact: true });
const filters = (page: Page) => page.getByRole('group', { name: 'Active filters' });

test('the sound is measured when the person asks, then songs that sound alike come first', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The analysis runs one time.');
  test.setTimeout(300_000);
  const map = serverFile('analysis/map.json');
  const { tracks } = JSON.parse(await readFile(map, 'utf8'));
  await writeFile(map, JSON.stringify({ version: 1, tracks }));

  await order(page).selectOption({ label: 'Sounds like' });
  await expect(page.getByText('The sound of this track is not measured yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Measure sound' }).click();
  await expect(rows(page).first()).toContainText(/BPM|same tempo/, { timeout: 240_000 });

  await page.getByRole('button', { name: 'Sort by name' }).click();
  await expect(order(page)).toHaveValue('name');

  // A group of songs without a tag is only chosen. Nothing is saved. These few songs have no group.
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: 'Suggest a group' }).click();
  await expect(page.getByText(/similar (untagged )?tracks/)).toBeVisible();
  expect((await personOf(page.request)).tags).toEqual({});

  // "Find similar" starts from the songs with a word, and shows only songs without it.
  const [{ id }] = (await libraryOf(page.request)).tracks;
  await act(page.request, session, { type: 'tag', ids: [id], tag: 'test sound', on: true, before: { [id]: [] } });
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.locator('.tag-filter [data-word="test sound"]').click();
  await page.getByRole('button', { name: 'Find similar' }).click();
  await expect(page.getByRole('group', { name: 'Suggested tracks' })).toContainText('like the test sound tracks');
  await expect(filters(page).getByRole('button', { name: 'without test sound' })).toBeVisible();
  await expect(rows(page).first()).toBeVisible();
  await expect(rows(page).filter({ hasText: 'test sound' })).toHaveCount(0);
});

test('a word from VirtualDJ is an offer until the person keeps it', async ({ page, request }) => {
  const word = `test ${Date.now()}`;
  const database = serverFile('VirtualDJ/database.xml');
  const original = await readFile(database, 'utf8');
  let songs = 0;
  await writeFile(database, original.replace(/<Tags /g, (tags) => (songs++ < 2 ? `${tags}User1="#${word.replace(' ', '_')}" Stars="5" ` : tags)));
  try {
    let library: Library;
    await expect.poll(async () => (library = await libraryOf(request)).tracks.filter((t) => t.virtualDj?.words.includes(word)).length).toBe(2);
    const offered = withoutCopies(library!.tracks, new Set()).filter((t) => t.virtualDj?.words.includes(word)).length;
    const chip = page.getByRole('group', { name: 'From VirtualDJ' }).getByRole('button', { name: `${word} ${offered}` });
    await chip.click();
    await expect(rows(page)).toHaveCount(offered);
    await page.getByRole('textbox', { name: 'Tag name' }).fill(`${word} kept`);
    await page.getByRole('button', { name: /^Keep on \d+ tracks?$/ }).click();
    await expect(rows(page).first()).toBeVisible();
    await expect(chip).toHaveCount(0);
    await expect.poll(async () => Object.values((await personOf(request)).tags).filter((tags) => tags.includes(`${word} kept`)).length).toBe(offered);
    await page.getByRole('button', { name: /^Undo/ }).click();
    await expect(chip).toBeVisible();

    // The search knows the stars, and Collect shows the way back to the words.
    await page.getByRole('searchbox', { name: 'Search' }).fill('5*');
    await expect(rows(page).first()).toBeVisible();
    await order(page).selectOption({ label: 'By stars' });
    await expect(rows(page).first()).toContainText('★★★★★');
    await page.getByRole('button', { name: 'Hide VirtualDJ tags' }).click();
    await step(page, 'Collect').click();
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(chip).toBeVisible();
  } finally {
    await writeFile(database, original);
  }
});
