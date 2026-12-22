import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Library, TrackDetail } from '../../core/types';
import { newSession, openStep } from './work';

const STEMS = ['vocal', 'hihat', 'bass', 'instruments', 'kick'];

/** The five streams of a stem file of VirtualDJ. Here each one has the full sound. */
const makeStems = (song: string) =>
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', song, ...STEMS.flatMap((name, i) => ['-map', '0:a:0', `-metadata:s:a:${i}`, `title=${name}`]), '-ac', '1', '-c:a', 'aac', '-f', 'matroska', `${song}.vdjstems`]);

test('a song without a full waveform gets it while the person looks at it', async ({ page, request, browserName, isMobile }) => {
  test.skip(browserName === 'webkit' || isMobile, 'The work is in the server.');
  test.skip(!existsSync('analysis/.venv'), 'This needs the analysis part: npm run setup:analysis');
  test.setTimeout(120_000);
  const title = 'Rooftop Runner';
  const { id: track } = ((await (await request.get('/api/library')).json()) as Library).tracks.find((t) => t.title === title)!;
  const { path } = (await (await request.get(`/api/tracks/${track}`)).json()) as TrackDetail;
  makeStems(path);
  rmSync(join(path.split('/Music/')[0], 'analysis/waves', `${track}.bin`));

  const answers: number[] = [];
  page.on('response', (answer) => answer.url().includes(`/tracks/${track}/wave`) && answers.push(answer.status()));
  await openStep(page, (await newSession(request, `Wave ${Date.now()}`)).id, 'explore');
  await page.getByRole('searchbox', { name: 'Search' }).fill(title);
  await page.locator('.result').filter({ hasText: title }).first().click();
  await expect(page.getByRole('region', { name: 'Deck' }).getByRole('heading')).toContainText(title);
  await expect.poll(() => [answers[0], answers.at(-1)], { timeout: 100_000 }).toEqual([404, 200]);
});
