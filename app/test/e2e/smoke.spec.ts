import { expect } from '@playwright/test';
import { libraryOf, test } from './work';

test('Musicky opens with the five steps and all tracks', async ({ page, request }) => {
  await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('button');
  await expect(steps).toHaveText([/Collect/, /Explore/, /Check/, /Build/, /Export/]);
  await expect(steps.first()).toContainText(`${(await libraryOf(request)).tracks.length} tracks`);
});
