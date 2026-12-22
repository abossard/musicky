import { test, expect, uniqueName } from '../fixtures/app-fixture';

test.describe('Shift+Hover Song Preview', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('shift+hover on a song card starts playback', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    const firstSong = setViewPage.songCards.first();
    await expect(firstSong).toBeVisible({ timeout: 5000 });

    // Hover over the song card while holding Shift
    await firstSong.hover({ modifiers: ['Shift'] });
    await page.waitForTimeout(1000);

    // Verify an audio element has a source loaded
    const audioSrc = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return audio?.src || null;
    });
    expect(audioSrc).toBeTruthy();
  });

  test('hovering without shift does not trigger playback', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    const firstSong = setViewPage.songCards.first();
    await expect(firstSong).toBeVisible({ timeout: 5000 });

    // Hover WITHOUT shift
    await firstSong.hover();
    await page.waitForTimeout(500);

    // No audio should be playing
    const audioSrc = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return audio?.src || null;
    });
    expect(audioSrc).toBeFalsy();
  });

  test('shift+hover on different songs switches playback', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount < 2, 'Need at least 2 songs');

    const firstSong = setViewPage.songCards.nth(0);
    const secondSong = setViewPage.songCards.nth(1);

    // Shift+hover first song
    await firstSong.hover({ modifiers: ['Shift'] });
    await page.waitForTimeout(1000);

    const firstAudioSrc = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return audio?.src || null;
    });
    expect(firstAudioSrc).toBeTruthy();

    // Move to second song with shift
    await secondSong.hover({ modifiers: ['Shift'] });
    await page.waitForTimeout(1000);

    const secondAudioSrc = await page.evaluate(() => {
      const audio = document.querySelector('audio');
      return audio?.src || null;
    });
    expect(secondAudioSrc).toBeTruthy();
    expect(secondAudioSrc).not.toBe(firstAudioSrc);
  });
});

test.describe('Preview Start Offset Setting', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('settings drawer shows preview start offset control', async ({ setViewPage, page }) => {
    // Open settings drawer
    await setViewPage.settingsButton.click();

    // Wait for the drawer to appear
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible({ timeout: 5000 });

    // Find the preview offset input
    const offsetInput = drawer.getByLabel(/preview start offset/i);
    await expect(offsetInput).toBeVisible({ timeout: 3000 });

    // Value should be a number with 's' suffix
    const value = await offsetInput.inputValue();
    expect(value).toMatch(/^\d+s$/);
  });

  test('can change preview start offset', async ({ setViewPage, page }) => {
    await setViewPage.settingsButton.click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toBeVisible({ timeout: 5000 });

    const offsetInput = drawer.getByLabel(/preview start offset/i);
    await offsetInput.fill('30');
    await offsetInput.blur();

    // Close and reopen to verify persistence
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await setViewPage.settingsButton.click();

    const drawer2 = page.getByRole('dialog');
    await expect(drawer2).toBeVisible({ timeout: 5000 });
    const offsetInput2 = drawer2.getByLabel(/preview start offset/i);
    await expect(offsetInput2).toHaveValue('30s');

    // Reset to default
    await offsetInput2.fill('25');
    await offsetInput2.blur();
  });
});

test.describe('Moodboard Switcher', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('toolbar shows "All Songs" by default', async ({ setViewPage }) => {
    await expect(setViewPage.moodboardSwitcherTrigger).toBeVisible({ timeout: 5000 });
    await expect(setViewPage.moodboardSwitcherTrigger).toContainText('All Songs');
  });

  test('clicking toolbar opens moodboard switcher modal', async ({ setViewPage, page }) => {
    await setViewPage.moodboardSwitcherTrigger.click();

    // Modal should open with search input
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });

    // "All Songs" option should be visible and marked active
    const allSongsOption = page.locator('[data-testid="moodboard-switcher-all"]');
    await expect(allSongsOption).toBeVisible();
    await expect(allSongsOption).toContainText('All Songs');
    await expect(allSongsOption).toContainText('active');
  });

  test('can create a new moodboard from switcher', async ({ setViewPage, page }) => {
    const name = uniqueName('E2E Moodboard');

    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });

    // Type a name that doesn't match any existing moodboard
    await setViewPage.moodboardSwitcherInput.fill(name);
    await page.waitForTimeout(300);

    // "Create" option should appear
    const createOption = page.locator('[data-testid="moodboard-switcher-create"]');
    await expect(createOption).toBeVisible({ timeout: 3000 });
    await expect(createOption).toContainText(name);

    // Click to create
    await createOption.click();
    await page.waitForTimeout(500);

    // Toolbar should now show the new moodboard name
    await expect(setViewPage.moodboardSwitcherTrigger).toContainText(name, { timeout: 5000 });
  });

  test('can switch between moodboards', async ({ setViewPage, page }) => {
    // Create a moodboard first
    const name = uniqueName('Switch Test');
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
    await setViewPage.moodboardSwitcherInput.fill(name);
    await page.waitForTimeout(300);
    const createOption = page.locator('[data-testid="moodboard-switcher-create"]');
    await createOption.click();
    await page.waitForTimeout(500);
    await expect(setViewPage.moodboardSwitcherTrigger).toContainText(name, { timeout: 5000 });

    // Now switch back to All Songs
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
    const allSongs = page.locator('[data-testid="moodboard-switcher-all"]');
    await allSongs.click();
    await page.waitForTimeout(500);

    await expect(setViewPage.moodboardSwitcherTrigger).toContainText('All Songs', { timeout: 5000 });
  });

  test('search filters moodboard list', async ({ setViewPage, page }) => {
    // Create two moodboards with unique, distinct prefixes
    const suffix = Date.now().toString(36);
    const name1 = `Xalpha-${suffix}`;
    const name2 = `Ybeta-${suffix}`;

    for (const name of [name1, name2]) {
      await setViewPage.moodboardSwitcherTrigger.click();
      await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
      await setViewPage.moodboardSwitcherInput.fill(name);
      await page.waitForTimeout(300);
      await page.locator('[data-testid="moodboard-switcher-create"]').click();
      await page.waitForTimeout(500);
    }

    // Open switcher and search for the unique alpha name
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
    await setViewPage.moodboardSwitcherInput.fill(`Xalpha-${suffix}`);
    await page.waitForTimeout(300);

    // Only the matching moodboard should be visible
    const items = page.locator('[data-testid="moodboard-switcher-item"]');
    const count = await items.count();
    expect(count).toBe(1);
    await expect(items.first()).toContainText(`Xalpha-${suffix}`);
  });

  test('Escape closes the switcher modal', async ({ setViewPage, page }) => {
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });

    await page.keyboard.press('Escape');
    await expect(setViewPage.moodboardSwitcherInput).not.toBeVisible({ timeout: 3000 });
  });

  test('can delete a moodboard from switcher', async ({ setViewPage, page }) => {
    const name = uniqueName('DeleteMe');

    // Create a moodboard
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
    await setViewPage.moodboardSwitcherInput.fill(name);
    await page.waitForTimeout(300);
    await page.locator('[data-testid="moodboard-switcher-create"]').click();
    await page.waitForTimeout(500);

    // Re-open switcher and find the moodboard
    await setViewPage.moodboardSwitcherTrigger.click();
    await expect(setViewPage.moodboardSwitcherInput).toBeVisible({ timeout: 5000 });
    await setViewPage.moodboardSwitcherInput.fill(name);
    await page.waitForTimeout(300);

    const items = page.locator('[data-testid="moodboard-switcher-item"]');
    await expect(items.first()).toContainText(name);

    // Click the delete button
    const deleteBtn = page.locator('[data-testid="moodboard-switcher-delete"]').first();
    await deleteBtn.click();
    await page.waitForTimeout(500);

    // Clear search to see all — the deleted one should be gone
    await setViewPage.moodboardSwitcherInput.fill(name);
    await page.waitForTimeout(300);
    const remainingItems = page.locator('[data-testid="moodboard-switcher-item"]');
    await expect(remainingItems).toHaveCount(0);
  });
});

test.describe('Genre/Mood Shortcuts', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('pressing 1 on focused song toggles first genre', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Focus first song with arrow key
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);

    // Check for focused card
    const focusedCard = page.locator('[data-testid="song-card-focused"]');
    await expect(focusedCard).toBeVisible({ timeout: 3000 });

    // Press 1 to toggle first genre
    await page.keyboard.press('1');
    await page.waitForTimeout(500);

    // Verify the tag palette shows the genre as active (tag palette should be visible)
    const tagPalette = page.locator('[data-testid="tag-palette"]');
    if (await tagPalette.isVisible()) {
      // At least one genre badge should have filled variant (active)
      const activeBadge = tagPalette.locator('.mantine-Badge-root[data-variant="filled"]').first();
      await expect(activeBadge).toBeVisible({ timeout: 3000 });
    }
  });

  test('pressing Shift+1 on focused song toggles first mood', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);

    const focusedCard = page.locator('[data-testid="song-card-focused"]');
    await expect(focusedCard).toBeVisible({ timeout: 3000 });

    // Press Shift+1 to toggle first mood
    await page.keyboard.press('Shift+1');
    await page.waitForTimeout(500);

    // The tag palette should reflect the mood toggle
    const tagPalette = page.locator('[data-testid="tag-palette"]');
    if (await tagPalette.isVisible()) {
      const activeBadge = tagPalette.locator('.mantine-Badge-root[data-variant="filled"]').first();
      await expect(activeBadge).toBeVisible({ timeout: 3000 });
    }
  });
});

test.describe('BPM Display', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('BPM is displayed prominently on song cards', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // BPM should be visible and use large font
    const firstCard = setViewPage.songCards.first();
    // BPM is rendered as a bold violet text with fontSize 14
    const bpmText = firstCard.locator('span').filter({ hasText: /^\d{2,3}$/ });
    if (await bpmText.count() > 0) {
      await expect(bpmText.first()).toBeVisible();
      const fontWeight = await bpmText.first().evaluate(el => getComputedStyle(el).fontWeight);
      expect(parseInt(fontWeight)).toBeGreaterThanOrEqual(700);
    }
  });
});

test.describe('Genre/Mood CRUD', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('can create a new genre via + button', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Click a song card to select it
    await setViewPage.songCards.first().click();
    await page.waitForTimeout(500);

    // Click the + button in genres section
    const addGenreBtn = page.locator('[data-testid="add-genre-btn"]');
    await expect(addGenreBtn).toBeVisible({ timeout: 3000 });
    await addGenreBtn.click();

    // Verify input appears
    const input = page.locator('[data-testid="new-genre-input"]');
    await expect(input).toBeVisible({ timeout: 2000 });

    // Type and submit
    await input.type('newgenre', { delay: 50 });
    await page.waitForTimeout(200);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);

    // Reload and check
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
    await setViewPage.songCards.first().click();
    await page.waitForTimeout(500);

    const tagPalette = page.locator('[data-testid="tag-palette"]');
    await expect(tagPalette).toContainText('newgenre', { timeout: 5000 });
  });

  test('pressing G opens genre create input', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);

    // Press G to trigger new genre input
    await page.keyboard.press('g');
    await page.waitForTimeout(300);

    const input = page.locator('[data-testid="new-genre-input"]');
    await expect(input).toBeVisible({ timeout: 3000 });

    // Escape to close
    await input.press('Escape');
    await expect(input).not.toBeVisible({ timeout: 2000 });
  });

  test('pressing M opens mood create input', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);

    await page.keyboard.press('m');
    await page.waitForTimeout(300);

    const input = page.locator('[data-testid="new-mood-input"]');
    await expect(input).toBeVisible({ timeout: 3000 });

    await input.press('Escape');
    await expect(input).not.toBeVisible({ timeout: 2000 });
  });
});
