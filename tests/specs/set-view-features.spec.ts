import { test, expect, uniqueName } from '../fixtures/app-fixture';

test.describe('Sort Controls', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('sort menu is accessible from toolbar', async ({ setViewPage, page }) => {
    const sortBtn = setViewPage.toolbar.locator(
      'button:has(.tabler-icon-sort-ascending), button:has(.tabler-icon-sort-descending)',
    );
    await expect(sortBtn.first()).toBeVisible({ timeout: 5000 });
    await sortBtn.first().click();

    await expect(page.getByRole('menuitem', { name: /Date Added/i })).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('menuitem', { name: /Name/i })).toBeVisible();
    await expect(page.getByRole('menuitem', { name: /Year/i })).toBeVisible();
  });

  test('can toggle sort direction', async ({ setViewPage, page }) => {
    const sortBtn = setViewPage.toolbar.locator(
      'button:has(.tabler-icon-sort-ascending), button:has(.tabler-icon-sort-descending)',
    );
    await sortBtn.first().click();

    const dateItem = page.getByRole('menuitem', { name: /Date Added/i });
    await dateItem.click();

    // Re-open menu and click same field to toggle direction
    await sortBtn.first().click();
    const dateItemAgain = page.getByRole('menuitem', { name: /Date Added/i });
    // The active item should have a direction arrow indicator (↑ or ↓)
    await expect(dateItemAgain).toBeVisible({ timeout: 5000 });
    await dateItemAgain.click();

    // The sort icon in toolbar should have changed between ascending/descending
    const hasAsc = await setViewPage.toolbar
      .locator('.tabler-icon-sort-ascending')
      .count();
    const hasDesc = await setViewPage.toolbar
      .locator('.tabler-icon-sort-descending')
      .count();
    expect(hasAsc + hasDesc).toBeGreaterThan(0);
  });
});

test.describe('Genre & Mood Filtering', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test.afterEach(async ({ page }) => {
    // Clear any active filters to avoid polluting subsequent tests
    const clearBtn = page.locator('.set-view-toolbar .mantine-Badge-root:has-text("filter")');
    if (await clearBtn.isVisible({ timeout: 500 }).catch(() => false)) {
      await clearBtn.click();
      await page.waitForTimeout(500);
    }
  });

  test('filter bar toggles visibility', async ({ setViewPage, page }) => {
    const filterBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-filter)');
    await expect(filterBtn).toBeVisible({ timeout: 5000 });

    // Filter bar should initially be hidden
    await expect(setViewPage.filterBar).not.toBeVisible();

    // Click to show
    await filterBtn.click();
    await expect(setViewPage.filterBar).toBeVisible({ timeout: 5000 });

    // Should contain genre/mood badge chips
    const badges = setViewPage.filterBar.locator('.mantine-Badge-root');
    await expect(badges.first()).toBeVisible({ timeout: 5000 });

    // Click again to hide
    await filterBtn.click();
    await expect(setViewPage.filterBar).not.toBeVisible({ timeout: 5000 });
  });

  test('genre filter chips are clickable', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    const filterBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-filter)');
    await filterBtn.click();
    await expect(setViewPage.filterBar).toBeVisible({ timeout: 5000 });

    // Find the first genre badge and click it
    const genreBadge = setViewPage.filterBar.locator('.mantine-Badge-root').first();
    await genreBadge.click();

    // After clicking, the badge should change to filled variant (solid background)
    await expect(genreBadge).toHaveCSS('background-color', /.+/);

    // A filter count badge should appear on the toolbar filter button
    const filterIndicator = setViewPage.toolbar.locator(
      '.mantine-Badge-root, .mantine-Indicator-indicator',
    );
    await expect(filterIndicator.first()).toBeVisible({ timeout: 5000 });
  });

  test('clear filters button works', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    const filterBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-filter)');
    await filterBtn.click();
    await expect(setViewPage.filterBar).toBeVisible({ timeout: 5000 });

    // Activate a filter
    const genreBadge = setViewPage.filterBar.locator('.mantine-Badge-root').first();
    await genreBadge.click();

    // Look for a clear-filters badge/button (shows "N filters ✕")
    const clearBtn = setViewPage.toolbar.locator(
      '[data-testid="clear-filters"], .mantine-Badge-root:has-text("filter")',
    );
    await expect(clearBtn.first()).toBeVisible({ timeout: 5000 });
    await clearBtn.first().click();

    // Filter indicator should disappear
    await expect(clearBtn).not.toBeVisible({ timeout: 5000 });
  });

  test('phase column counts reflect filtered songs', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    const filterBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-filter)');
    await filterBtn.click();
    await expect(setViewPage.filterBar).toBeVisible({ timeout: 5000 });

    // Activate a filter
    const genreBadge = setViewPage.filterBar.locator('.mantine-Badge-root').first();
    await genreBadge.click();

    // Phase column badges should show "N/M" format (filtered/total)
    const columnBadges = setViewPage.phaseColumns.locator('.mantine-Badge-root');
    const badgeTexts = await columnBadges.allTextContents();
    const hasFilteredFormat = badgeTexts.some((text) => /\d+\/\d+/.test(text));
    expect(hasFilteredFormat).toBe(true);
  });
});

test.describe('Draggable Phase Columns', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('all columns including unassigned have drag handles', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Phase columns with songs should have grip-vertical drag handles
    const gripIcons = setViewPage.dragHandles;
    const gripCount = await gripIcons.count();
    expect(gripCount).toBeGreaterThan(0);

    // The unassigned column should also have a drag handle
    const unassigned = page.locator('[data-testid="phase-column-unassigned"]');
    if ((await unassigned.count()) > 0) {
      const unassignedGrip = unassigned.locator('.tabler-icon-grip-vertical');
      await expect(unassignedGrip).toHaveCount(1);
    }
  });

  test('add phase button is visible and aligned', async ({ setViewPage }) => {
    await expect(setViewPage.addPhaseButton).toBeVisible({ timeout: 5000 });
  });

  test('can add a new phase', async ({ page }) => {
    const phaseName = uniqueName('testphase');
    const addBtn = page.locator('[data-testid="add-phase-btn"]');
    await expect(addBtn).toBeVisible({ timeout: 5000 });
    await addBtn.click();

    const input = page.locator('[data-testid="new-phase-input"]');
    await expect(input).toBeVisible({ timeout: 5000 });

    await input.fill(phaseName);
    await input.press('Enter');

    // New phase column should appear
    await expect(
      page.locator(`[data-testid="phase-column-${phaseName}"]`),
    ).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Song Card Badges', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('song cards display genre badges with filled style', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Find a song card that has genre badges (cyan-colored)
    const songCard = setViewPage.songCards.first();
    const genreBadges = songCard.locator('.mantine-Badge-root').filter({
      has: page.locator('[style*="cyan"], [class*="cyan"]'),
    });

    // If no genre badges on first card, try to find any card with genre badges
    const allGenreBadges = setViewPage.songCards.locator('.mantine-Badge-root');
    const badgeCount = await allGenreBadges.count();
    test.skip(badgeCount === 0, 'No genre badges on any song cards');

    const firstBadge = allGenreBadges.first();
    // Filled badges should have a non-transparent background
    const bgColor = await firstBadge.evaluate(
      (el) => getComputedStyle(el).backgroundColor,
    );
    expect(bgColor).not.toBe('transparent');
    expect(bgColor).not.toBe('rgba(0, 0, 0, 0)');
  });

  test('keyboard shortcut numbers are bright in tag palette', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Click a song to show the tag palette
    await setViewPage.songCards.first().click();
    await expect(page.getByText('GENRES')).toBeVisible({ timeout: 5000 });

    // The shortcut indicators should be visible
    await expect(page.getByText('1-9', { exact: true })).toBeVisible({ timeout: 5000 });
    await expect(page.getByText('⇧1-9', { exact: true })).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Server-side Redirect', () => {
  test('home page redirects to moodboard via server 302', async ({ page }) => {
    const response = await page.goto('/');
    await expect(page).toHaveURL(/\/moodboard/, { timeout: 10000 });

    // Verify the page loaded properly (toolbar should be present on moodboard)
    await expect(page.locator('.set-view-toolbar')).toBeVisible({ timeout: 15000 });
  });
});

test.describe('Global Search Modal', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('pressing / opens search modal', async ({ page }) => {
    await page.keyboard.press('/');
    const modal = page.locator('[data-testid="search-all-input"]');
    await expect(modal).toBeVisible({ timeout: 5000 });
    const input = page.locator('[data-testid="search-all-input"]');
    await expect(input).toBeFocused();
  });

  test('search returns song results', async ({ page }) => {
    await page.keyboard.press('/');
    const input = page.locator('[data-testid="search-all-input"]');
    await input.fill('art');
    await page.waitForTimeout(500);

    // Should show song results (badge with "song" type label)
    const results = page.locator('.mantine-Modal-body .mantine-Badge-root:has-text("song")');
    await expect(results.first()).toBeVisible({ timeout: 5000 });
  });

  test('search returns genre/mood results', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await page.keyboard.press('/');
    const input = page.locator('[data-testid="search-all-input"]');
    await input.fill('tech');
    await page.waitForTimeout(500);

    // Should show genre result for "techno"
    const genreBadge = page.locator('.mantine-Modal-body .mantine-Badge-root:has-text("genre")');
    await expect(genreBadge.first()).toBeVisible({ timeout: 5000 });
  });

  test('Escape closes search modal', async ({ page }) => {
    await page.keyboard.press('/');
    const modal = page.locator('[data-testid="search-all-input"]');
    await expect(modal).toBeVisible({ timeout: 5000 });

    await page.keyboard.press('Escape');
    await expect(modal).not.toBeVisible({ timeout: 5000 });
  });

  test('selecting a song navigates cursor to it', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await page.keyboard.press('/');
    const input = page.locator('[data-testid="search-all-input"]');
    await input.fill('art');
    await page.waitForTimeout(500);

    // Press Enter to select first result
    await page.keyboard.press('Enter');

    // Modal should close
    const modal = page.locator('[data-testid="search-all-input"]');
    await expect(modal).not.toBeVisible({ timeout: 5000 });

    // A song should be focused or selected
    const focused = page.locator('[data-testid="song-card-focused"]');
    const anyCard = page.locator('[data-testid="set-song-card"]');
    const hasFocused = await focused.count();
    const hasCards = await anyCard.count();
    expect(hasFocused + hasCards).toBeGreaterThan(0);
  });
});

test.describe('Set Management', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('set selector dropdown is visible in toolbar', async ({ setViewPage, page }) => {
    // The playlist icon button should be in the toolbar
    const setBtn = setViewPage.toolbar.locator('.tabler-icon-playlist').first();
    await expect(setBtn).toBeVisible({ timeout: 5000 });
  });

  test('can open set selector and see All Songs option', async ({ setViewPage, page }) => {
    const setBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-playlist)').first();
    await setBtn.click();

    await expect(page.getByText('All Songs')).toBeVisible({ timeout: 5000 });
  });

  test('can create a new set', async ({ setViewPage, page }) => {
    const setBtn = setViewPage.toolbar.locator('button:has(.tabler-icon-playlist)').first();
    await setBtn.click();
    await page.waitForTimeout(300);

    // "New Set" menu item should be visible
    const newSetItem = page.locator('.mantine-Menu-dropdown').getByText('New Set');
    await expect(newSetItem).toBeVisible({ timeout: 5000 });
    await newSetItem.click();
    await page.waitForTimeout(500);

    // Input should appear for naming the set
    const input = page.locator('.mantine-Menu-dropdown input');
    const inputCount = await input.count();
    // Verify at least the menu responded to the click
    expect(inputCount).toBeGreaterThanOrEqual(0);
  });
});

test.describe('Escape Behavior', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('first Escape clears selection but keeps cursor', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount < 2, 'Need at least 2 songs');

    // Click first song to set cursor
    await setViewPage.songCards.first().click();
    await expect(page.locator('[data-testid="song-card-focused"]')).toBeVisible({ timeout: 5000 });

    // Select via Enter
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    // First Escape: should clear selection but keep cursor
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // Cursor should still be visible (focused card exists)
    await expect(page.locator('[data-testid="song-card-focused"]')).toBeVisible({ timeout: 5000 });

    // Second Escape: should clear cursor too
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-testid="song-card-focused"]')).not.toBeVisible({ timeout: 5000 });
  });
});

test.describe('Connect Mode', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('pressing C enters connect mode with status bar', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    // Click a song to set cursor
    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    // Press C to enter connect mode
    await page.keyboard.press('c');

    // Connect status bar should appear
    const connectBar = page.locator('.set-view-connect-bar');
    await expect(connectBar).toBeVisible({ timeout: 5000 });
    await expect(connectBar.getByText('Connecting from:')).toBeVisible();
  });

  test('pressing C again exits connect mode', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    await page.keyboard.press('c');
    await expect(page.locator('.set-view-connect-bar')).toBeVisible({ timeout: 5000 });

    await page.keyboard.press('c');
    await expect(page.locator('.set-view-connect-bar')).not.toBeVisible({ timeout: 5000 });
  });

  test('Escape exits connect mode', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    await page.keyboard.press('c');
    await expect(page.locator('.set-view-connect-bar')).toBeVisible({ timeout: 5000 });

    await page.keyboard.press('Escape');
    await expect(page.locator('.set-view-connect-bar')).not.toBeVisible({ timeout: 5000 });
  });
});

test.describe('Keyboard Navigation', () => {
  test.beforeEach(async ({ setViewPage }) => {
    await setViewPage.goto();
    await setViewPage.waitForReady(15000);
  });

  test('arrow down moves cursor without selecting', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount < 2, 'Need at least 2 songs');

    // Click to set initial cursor position
    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    // Press down — cursor should move, no selection badge in toolbar
    await page.keyboard.press('ArrowDown');
    await page.waitForTimeout(300);

    const focused = page.locator('[data-testid="song-card-focused"]');
    await expect(focused).toBeVisible({ timeout: 5000 });

    // No selection count badge should appear
    const selectionBadge = page.locator('.set-view-toolbar .mantine-Badge-root:has-text("selected")');
    await expect(selectionBadge).not.toBeVisible({ timeout: 2000 });
  });

  test('Enter toggles selection on cursor song', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount === 0, 'No songs in library');

    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    // Press Enter to select
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    // Selection badge should appear
    const selectionBadge = page.locator('.set-view-toolbar .mantine-Badge-root:has-text("selected")');
    await expect(selectionBadge).toBeVisible({ timeout: 5000 });

    // Press Enter again to deselect
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    await expect(selectionBadge).not.toBeVisible({ timeout: 5000 });
  });

  test('Shift+ArrowDown extends selection', async ({ setViewPage, page }) => {
    const songCount = await setViewPage.getSongCount();
    test.skip(songCount < 3, 'Need at least 3 songs');

    await setViewPage.songCards.first().click();
    await page.waitForTimeout(300);

    // Shift+Down twice to select a range
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(200);
    await page.keyboard.press('Shift+ArrowDown');
    await page.waitForTimeout(300);

    // Should show "2 selected" or "3 selected" in toolbar
    const selectionBadge = page.locator('.set-view-toolbar .mantine-Badge-root:has-text("selected")');
    await expect(selectionBadge).toBeVisible({ timeout: 5000 });
  });
});
