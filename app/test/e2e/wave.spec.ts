import { expect } from '@playwright/test';
import { existsSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import type { Track, TrackDetail } from '../../core/types';
import { clearSongs, libraryOf, newSession, openStep, test } from './work';

test('a song gets its full waveform after a click, not before', async ({ page, request, browserName, isMobile }) => {
  test.skip(browserName === 'webkit' || isMobile, 'The work is in the server.');
  test.skip(!existsSync('analysis/.venv'), 'This needs the analysis part: npm run setup:analysis');
  test.setTimeout(120_000);
  const pathOf = async ({ id }: Track) => ((await (await request.get(`/api/tracks/${id}`)).json()) as TrackDetail).path;
  const paths = await Promise.all(clearSongs((await libraryOf(request)).tracks).map(async ({ id, title }) => ({ track: id, title, path: await pathOf({ id } as Track) })));
  const { track, title, path } = paths.find((song) => existsSync(`${song.path}.vdjstems`))!;
  const analysis = join(path.split('/Music/')[0], 'analysis');
  rmSync(join(analysis, 'waves', `${track}.bin`));
  utimesSync(join(analysis, 'index.json'), new Date(), new Date()); // The server reads the analysis again.
  await expect.poll(async () => (await libraryOf(request)).tracks.find((t) => t.id === track)!.wave, { timeout: 30_000 }).toBeUndefined();

  const answers: number[] = [];
  page.on('response', (answer) => answer.url().includes(`/tracks/${track}/wave`) && answers.push(answer.status()));
  await openStep(page, (await newSession(request, `Wave ${Date.now()}`)).id, 'explore');
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  await page.locator('.result').filter({ hasText: title }).first().click();
  await expect(page.getByRole('region', { name: 'Deck' }).getByRole('heading')).toContainText(title);
  const wish = page.getByRole('button', { name: 'Make the full waveform' });
  await expect(wish).toBeVisible();
  expect(answers).toEqual([404]);
  await wish.click();
  await expect(wish).toHaveCount(0);
  await expect.poll(() => answers.at(-1), { timeout: 100_000 }).toBe(200);
  await expect(page.locator('.full-wave')).toHaveCount(0);
});
