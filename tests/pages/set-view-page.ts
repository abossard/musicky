import { type Page, type Locator, expect } from '@playwright/test';

export class SetViewPage {
  readonly page: Page;
  readonly toolbar: Locator;
  readonly phaseColumns: Locator;
  readonly songCards: Locator;
  readonly tagPalette: Locator;
  readonly shortcutHelp: Locator;
  readonly sortButton: Locator;
  readonly filterButton: Locator;
  readonly filterBar: Locator;
  readonly addPhaseButton: Locator;
  readonly dragHandles: Locator;
  readonly moodboardSwitcherTrigger: Locator;
  readonly moodboardSwitcherInput: Locator;
  readonly settingsButton: Locator;

  constructor(page: Page) {
    this.page = page;
    this.toolbar = page.locator('.set-view-toolbar');
    this.phaseColumns = page.locator('[data-testid^="phase-column-"]');
    this.songCards = page.locator('[data-testid="set-song-card"]');
    this.tagPalette = page.locator('.tag-palette-sidebar');
    this.shortcutHelp = page.getByRole('dialog', { name: /shortcut|keyboard/i });
    this.sortButton = this.toolbar.locator('button').filter({ has: page.locator('svg.tabler-icon-sort-ascending, svg.tabler-icon-sort-descending, .tabler-icon-sort-ascending, .tabler-icon-sort-descending') });
    this.filterButton = this.toolbar.locator('button').filter({ has: page.locator('.tabler-icon-filter') });
    this.filterBar = page.locator('.set-view-filter-bar');
    this.addPhaseButton = page.locator('[data-testid="add-phase-btn"]');
    this.dragHandles = page.locator('.tabler-icon-grip-vertical');
    this.moodboardSwitcherTrigger = page.locator('[data-testid="moodboard-switcher-trigger"]');
    this.moodboardSwitcherInput = page.locator('[data-testid="moodboard-switcher-input"]');
    this.settingsButton = page.locator('[data-testid="settings-btn"]');
  }

  async goto() {
    await this.page.goto('/moodboard');
    await this.page.waitForLoadState('domcontentloaded');
  }

  async waitForReady(timeout = 15000) {
    await expect(this.toolbar).toBeVisible({ timeout });
  }

  async getSongCount() {
    return this.songCards.count();
  }

  async getPhaseColumnCount() {
    return this.phaseColumns.count();
  }
}
