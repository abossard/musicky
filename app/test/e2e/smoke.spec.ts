import { expect, test } from '@playwright/test';

test('Musicky opens with the five steps and all tracks', async ({ page }) => {
  await page.goto('/');
  const steps = page.getByRole('navigation', { name: 'Steps' }).getByRole('button');
  await expect(steps).toHaveText([/Collect/, /Explore/, /Check/, /Build/, /Export/]);
  await expect(steps.first()).toContainText('14 tracks');
});
