import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByLabel('Experiment title')).toHaveValue('Code Review Prompt v1 vs v2');
  await expect(page.getByRole('status').filter({ hasText: 'Saved locally' })).toBeVisible();
}
test('seeds two experiments, saves edits across reloads and searches their content', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const network: string[] = [];
  page.on('request', (request) => {
    if (!request.url().startsWith('https://127.0.0.1:4173')) network.push(request.url());
  });
  await ready(page);
  await expect(
    page.getByRole('navigation', { name: 'Saved experiments' }).getByRole('button'),
  ).toHaveCount(2);
  await page.screenshot({ path: '/tmp/promptdiff-desktop.png', fullPage: true });
  await page
    .getByLabel('Variant A prompt', { exact: true })
    .fill('Review this function.\nPersistence-marker-42');
  await expect(page.getByRole('status').filter({ hasText: 'Saved locally' })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue(
    'Review this function.\nPersistence-marker-42',
  );
  await page.keyboard.press('Control+k');
  await expect(page.getByLabel('Search experiments', { exact: true })).toBeFocused();
  await page.getByLabel('Search experiments', { exact: true }).fill('Persistence-marker-42');
  await expect(
    page.getByRole('navigation', { name: 'Saved experiments' }).getByRole('button'),
  ).toHaveCount(1);
  expect(errors).toEqual([]);
  expect(network).toEqual([]);
});

test('compares outputs in both layouts and supports whitespace and shortcuts', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Output text', exact: true }).click();
  await page.getByLabel('Variant A output', { exact: true }).fill('  hello world  \nold line');
  await page.getByLabel('Variant B output', { exact: true }).fill('hello world\nnew line');
  await page.getByLabel('Ignore whitespace', { exact: true }).check();
  await page.getByRole('button', { name: 'Unified', exact: true }).click();
  await expect(page.locator('.diff-table')).toHaveClass(/unified/);
  await expect(page.locator('.diff-count.added')).toHaveText('+1');
  await expect(page.locator('.diff-count.removed')).toHaveText('−1');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('region', { name: 'Diff visualization' })).toHaveCount(0);
  await page.keyboard.press('Control+Enter');
  await expect(page.getByRole('region', { name: 'Diff visualization' })).toBeVisible();
  await page.keyboard.press('Alt+s');
  await expect(page.getByLabel('Variant A output', { exact: true })).toHaveValue(
    'hello world\nnew line',
  );
  await expect(page.getByLabel('Variant B output', { exact: true })).toHaveValue(
    '  hello world  \nold line',
  );
});

test('calculates rubric scores, preserves overrides and exports a full report', async ({
  page,
}) => {
  await ready(page);
  await page.getByRole('tab', { name: 'Rubric evaluation' }).click();
  await page.getByRole('button', { name: 'Clarity variant A: 5 of 5', exact: true }).click();
  await page.getByLabel('Weight for Clarity', { exact: true }).selectOption('5');
  await page.getByLabel('Winner override', { exact: true }).selectOption('A');
  await page.getByRole('tab', { name: 'Export report', exact: true }).click();
  await expect(page.locator('.markdown-preview')).toContainText('Variant A (manual override)');
  await page.getByRole('button', { name: 'Markdown', exact: true }).click();
  await expect(page.getByLabel('Markdown report source')).toHaveValue(/manual override/);
  const downloaded = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download .md', exact: true }).click();
  expect((await downloaded).suggestedFilename()).toBe('code-review-prompt-v1-vs-v2.md');
  await page.reload();
  await page.getByRole('tab', { name: 'Rubric evaluation' }).click();
  await expect(page.getByLabel('Winner override')).toHaveValue('A');
  await expect(page.getByLabel('Weight for Clarity')).toHaveValue('5');
  await expect(
    page.getByRole('button', { name: 'Clarity variant A: 5 of 5', exact: true }),
  ).toHaveAttribute('aria-pressed', 'true');
});

test('creates from templates, edits tags and resets only the samples', async ({ page }) => {
  await ready(page);
  await page.getByRole('button', { name: 'Open templates', exact: true }).click();
  await page.getByRole('button', { name: /JSON extractor/ }).click();
  await expect(page.getByLabel('Experiment title')).toHaveValue('JSON extraction experiment');
  await page.getByRole('button', { name: 'Add tag', exact: true }).click();
  await page.getByLabel('New tag', { exact: true }).fill('test');
  await page.getByLabel('New tag', { exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Remove tag test', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Reset demo data', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset demo data', exact: true })
    .click();
  await expect(
    page.getByRole('navigation', { name: 'Saved experiments' }).getByRole('button'),
  ).toHaveCount(3);
  await expect(page.getByLabel('Experiment title')).toHaveValue('JSON extraction experiment');
});

test('rejects bad imports atomically and imports colliding IDs as copies', async ({ page }) => {
  await ready(page);
  await page.getByLabel('Import JSON archive').setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{bad json'),
  });
  await expect(page.getByRole('alert').filter({ hasText: 'This file' })).toContainText(
    'not valid JSON',
  );
  await expect(
    page.getByRole('navigation', { name: 'Saved experiments' }).getByRole('button'),
  ).toHaveCount(2);
  await page.getByRole('button', { name: 'Dismiss notification' }).click();
  const archive = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export all', exact: true }).click();
  const file = await archive;
  const path = await file.path();
  if (!path) throw new Error('Missing archive download');
  await page.getByLabel('Import JSON archive').setInputFiles(path);
  await expect(
    page.getByRole('status').filter({ hasText: 'Imported 2 experiments' }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Saved experiments' }).getByRole('button'),
  ).toHaveCount(4);
});

test('handles 50k+ characters, empty text and editor clearing', async ({ page }) => {
  await ready(page);
  await page
    .getByLabel('Variant A prompt', { exact: true })
    .fill('Large original line. '.repeat(3000));
  await page
    .getByLabel('Variant B prompt', { exact: true })
    .fill('Large revised line. '.repeat(3000));
  await expect(page.locator('.diff-limit-note')).toBeVisible();
  await page.getByRole('button', { name: 'Clear variant A', exact: true }).click();
  await page.getByRole('button', { name: 'Clear text', exact: true }).click();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue('');
  await page.getByRole('button', { name: 'Clear variant B', exact: true }).click();
  await page.getByRole('button', { name: 'Clear text', exact: true }).click();
  await expect(page.getByText('Every iteration starts somewhere.')).toBeVisible();
});

test('stays within the mobile viewport across tabs and navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await page.screenshot({ path: '/tmp/promptdiff-mobile.png', fullPage: true });
  for (const width of [375, 390, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    for (const tab of ['Compare & diff', 'Rubric evaluation', 'Export report']) {
      await page.getByRole('tab', { name: tab, exact: true }).click();
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Open sidebar', exact: true }).click();
  await page.getByRole('button', { name: 'New experiment', exact: true }).click();
  await expect(page.getByLabel('Experiment title')).toHaveValue('Untitled experiment');
  await expect(page.getByRole('button', { name: 'Close navigation' })).toHaveCount(0);
});

test('shows a useful storage error instead of crashing when IndexedDB is blocked', async ({
  page,
}) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('IndexedDB access denied', 'SecurityError');
    };
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Local storage is unavailable' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Retry local storage' })).toBeVisible();
});

test('scrolls and resizes editors together without jumping to the shorter text', async ({
  page,
}) => {
  await ready(page);
  await page
    .getByLabel('Variant A prompt', { exact: true })
    .fill(Array.from({ length: 150 }, (_, i) => `Line ${i}`).join('\n'));
  await page
    .getByLabel('Variant B prompt', { exact: true })
    .fill(Array.from({ length: 80 }, (_, i) => `Other line ${i}`).join('\n'));
  await page
    .getByLabel('Variant A prompt', { exact: true })
    .evaluate((element: HTMLTextAreaElement) => {
      element.scrollTop = element.scrollHeight;
    });
  await expect
    .poll(() =>
      page
        .getByLabel('Variant A prompt', { exact: true })
        .evaluate((element: HTMLTextAreaElement) =>
          Math.round(element.scrollTop / (element.scrollHeight - element.clientHeight)),
        ),
    )
    .toBe(1);
  await expect
    .poll(() =>
      page
        .getByLabel('Variant B prompt', { exact: true })
        .evaluate((element: HTMLTextAreaElement) =>
          Math.round(element.scrollTop / (element.scrollHeight - element.clientHeight)),
        ),
    )
    .toBe(1);
  const grip = page.getByRole('separator', { name: 'Resize both editors' });
  await grip.focus();
  await grip.press('ArrowDown');
  await expect(grip).toHaveAttribute('aria-valuenow', '334');
  const heights = await page
    .locator('.editor-body')
    .evaluateAll((elements) => elements.map((element) => element.getBoundingClientRect().height));
  expect(heights).toEqual([334, 334]);
});

test('restores a demo in the open workspace as well as in IndexedDB', async ({ page }) => {
  await ready(page);
  const original = await page.getByLabel('Variant A prompt', { exact: true }).inputValue();
  await page.getByLabel('Variant A prompt', { exact: true }).fill('Temporary demo edit');
  await page.getByRole('button', { name: 'Reset demo data', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Reset demo data', exact: true })
    .click();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue(original);
  await page.reload();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue(original);
});
