import { copyFile, mkdir, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from '@playwright/test';
import type { FolderListing, JobStatus, TrackDetail } from '../../core/types';
import { libraryOf, newSession, openStep, test } from './work';

test('the person chooses two folders, takes one inside out, and nothing starts before the button', async ({ page, request }) => {
  // Real songs at a new place: Musicky does not know these files.
  const { tracks } = await libraryOf(request);
  const { path: song } = (await (await request.get(`/api/tracks/${tracks[0].id}`)).json()) as TrackDetail;
  const { path: music } = (await (await request.get('/api/folders')).json()) as FolderListing;
  const months = { 'New month': 2, 'New month/Remixes': 1, 'Other month': 3 };
  for (const [folder, files] of Object.entries(months)) {
    await mkdir(join(music, folder), { recursive: true });
    for (let i = 0; i < files; i++) await copyFile(song, join(music, folder, `${i}.mp3`));
  }
  try {
    await openStep(page, (await newSession(request, 'Collect test')).id, 'collect');
    await expect(page.getByRole('button', { name: 'Add 6 new files' })).toBeEnabled();
    await page.getByRole('button', { name: 'Add music' }).click();
    const dialog = page.getByRole('dialog', { name: 'Add music' });
    const analyze = dialog.getByRole('button', { name: /^Analyze/ });
    const box = (name: string) => dialog.getByRole('checkbox', { name: new RegExp(`^${name},`) });
    await expect(analyze).toBeDisabled();

    await box('Other month').check();
    await expect(analyze).toHaveText('Analyze 3 new tracks');
    await box('New month').check();
    await expect(analyze).toHaveText('Analyze 6 new tracks');
    // The same with the keys: open the folder, go to the one inside it, take it out, and go back.
    await page.keyboard.press('Enter');
    await expect(box('Remixes')).toBeChecked();
    for (const key of ['ArrowDown', 'Space']) await page.keyboard.press(key);
    await expect(box('Remixes')).not.toBeChecked();
    await expect(analyze).toHaveText('Analyze 5 new tracks');
    await expect(dialog.getByRole('status')).toContainText('Analysis takes about');
    await page.keyboard.press('ArrowLeft');
    await expect(box('New month')).toBeFocused();
    await expect(box('New month')).toHaveJSProperty('indeterminate', true);

    const chosen = dialog.getByRole('list', { name: 'Selected folders' });
    await expect(chosen.getByRole('listitem')).toHaveText([/^Other month.*3 new$/, /^New month.*without Remixes.*2 new$/]);
    await chosen.getByRole('button', { name: 'Remove Other month' }).click();
    await expect(analyze).toHaveText('Analyze 2 new tracks');
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    expect(((await (await request.get('/api/jobs')).json()) as JobStatus).job).toBeNull();
  } finally {
    for (const folder of Object.keys(months)) await rm(join(music, folder), { recursive: true, force: true });
  }
});
