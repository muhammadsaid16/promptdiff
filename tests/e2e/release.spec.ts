import { test, expect, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toBeVisible();
}
async function rejectMarkedWrites(page: Page, recoveryBlocked = false) {
  await page.addInitScript(
    ({ recoveryBlocked }) => {
      const original = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value: unknown, ...args: [] | [IDBValidKey]) {
        if (
          typeof value === 'object' &&
          value !== null &&
          'title' in value &&
          typeof value.title === 'string' &&
          value.title.includes('QUOTA-TEST')
        )
          throw new DOMException('Simulated quota exhausted', 'QuotaExceededError');
        return original.call(this, value, ...args);
      };
      if (recoveryBlocked) {
        const setItem = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key: string, value: string) {
          if (key.startsWith('promptdiff:recovery:'))
            throw new DOMException('Tab storage full', 'QuotaExceededError');
          return setItem.call(this, key, value);
        };
      }
    },
    { recoveryBlocked },
  );
}

test('failed drafts survive navigation and reload, and export all includes their recovery copies', async ({
  page,
}) => {
  await rejectMarkedWrites(page);
  await ready(page);
  await page.getByLabel('Experiment title').fill('QUOTA-TEST unsaved draft');
  await expect(page.getByRole('status', { name: 'Draft recovery' })).toContainText(
    'Could not save locally',
  );
  await page
    .getByRole('navigation', { name: 'Saved experiments' })
    .getByRole('button')
    .filter({ hasText: 'PRD Extraction Comparison' })
    .click();
  await page.getByRole('button', { name: 'QUOTA-TEST unsaved draft', exact: true }).click();
  await expect(page.getByLabel('Experiment title')).toHaveValue('QUOTA-TEST unsaved draft');
  page.on('dialog', (dialog) => {
    void dialog.accept();
  });
  await page.reload();
  await expect(page.getByLabel('Experiment title')).toHaveValue('QUOTA-TEST unsaved draft');
  await expect(page.getByRole('status', { name: 'Draft recovery' })).toContainText('recovered');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export all', exact: true }).click();
  const stream = await (await download).createReadStream();
  if (!stream) throw new Error('Missing backup stream');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  const archive: unknown = JSON.parse(Buffer.concat(chunks).toString());
  expect(JSON.stringify(archive)).toContain('QUOTA-TEST unsaved draft (unsaved draft)');
  await page.getByRole('button', { name: 'Use saved version', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Use saved version', exact: true })
    .click();
  await expect(page.getByLabel('Experiment title')).toHaveValue('Code Review Prompt v1 vs v2');
});

test('retains failed drafts in memory when reload recovery storage is full', async ({ page }) => {
  await rejectMarkedWrites(page, true);
  await ready(page);
  await page.getByLabel('Experiment title').fill('QUOTA-TEST in memory');
  await expect(page.getByRole('status', { name: 'Draft recovery' })).toContainText(
    'Reload recovery is unavailable',
  );
  await page
    .getByRole('navigation', { name: 'Saved experiments' })
    .getByRole('button')
    .filter({ hasText: 'PRD Extraction Comparison' })
    .click();
  await page.getByRole('button', { name: 'QUOTA-TEST in memory', exact: true }).click();
  await expect(page.getByLabel('Experiment title')).toHaveValue('QUOTA-TEST in memory');
});

async function lockWrites(page: Page) {
  await page.goto('/');
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const request = indexedDB.open('promptdiff-studio');
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const connection = request.result,
            transaction = connection.transaction('experiments', 'readwrite');
          const store = transaction.objectStore('experiments');
          let hold = true;
          Object.assign(window, {
            releaseTestLock: () => {
              hold = false;
            },
          });
          transaction.oncomplete = () => connection.close();
          const repeat = () => {
            store.get('demo-review').onsuccess = () => {
              if (hold) repeat();
            };
          };
          repeat();
          resolve();
        };
      }),
  );
}
async function unlockWrites(page: Page) {
  await page.evaluate(() => {
    const release = Reflect.get(window, 'releaseTestLock');
    if (typeof release !== 'function') throw new Error('Missing write lock');
    release();
  });
}

test('merges concurrent edits to different variants across two tabs', async ({ page, context }) => {
  await ready(page);
  const second = await context.newPage();
  await ready(second);
  const lock = await context.newPage();
  await lockWrites(lock);
  await page.getByLabel('Variant A prompt', { exact: true }).fill('Independent tab A edit');
  await second.getByLabel('Variant B prompt', { exact: true }).fill('Independent tab B edit');
  await unlockWrites(lock);
  await expect(page.locator('.save-status')).toContainText('Saved locally');
  await expect(second.locator('.save-status')).toContainText('Saved locally');
  await page.reload();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue(
    'Independent tab A edit',
  );
  await expect(page.getByLabel('Variant B prompt', { exact: true })).toHaveValue(
    'Independent tab B edit',
  );
});

test('preserves both versions of a conflicting cross-tab edit', async ({ page, context }) => {
  await ready(page);
  const second = await context.newPage();
  await ready(second);
  const lock = await context.newPage();
  await lockWrites(lock);
  await page.getByLabel('Variant A prompt', { exact: true }).fill('First tab version');
  await second.getByLabel('Variant A prompt', { exact: true }).fill('Second tab version');
  await unlockWrites(lock);
  await expect(second.getByRole('status', { name: 'Draft recovery' })).toContainText(
    'Another tab changed',
  );
  await expect(second.getByLabel('Variant A prompt', { exact: true })).toHaveValue(
    'Second tab version',
  );
  await second.getByRole('button', { name: 'Save draft as a copy', exact: true }).click();
  await expect(second.getByLabel('Experiment title')).toHaveValue(/recovered copy/);
  await expect(second.getByLabel('Variant A prompt', { exact: true })).toHaveValue(
    'Second tab version',
  );
  await page.reload();
  await page
    .getByRole('navigation', { name: 'Saved experiments' })
    .getByRole('button')
    .filter({ hasText: 'Code Review Prompt v1 vs v2' })
    .filter({ hasNotText: 'recovered copy' })
    .click();
  await expect(page.getByLabel('Variant A prompt', { exact: true })).toHaveValue(
    'First tab version',
  );
});

test('shows backup guidance and handles a denied persistence request', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.storage, 'persisted', { value: async () => false });
    Object.defineProperty(navigator.storage, 'persist', { value: async () => false });
  });
  await ready(page);
  await page.getByRole('button', { name: 'Storage and backups' }).click();
  await expect(page.getByRole('dialog')).toContainText('There is no cloud backup');
  await page.getByRole('button', { name: 'Protect local storage' }).click();
  await expect(page.getByRole('dialog')).toContainText('did not grant persistent storage');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export JSON backup' }).click();
  expect((await download).suggestedFilename()).toBe('promptdiff-archive.json');
});

test('serves security headers, hydrates under CSP, and caches only versioned assets immutably', async ({
  page,
  request,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|refused to (execute|load)/iu.test(message.text()))
      errors.push(message.text());
  });
  const response = await request.get('/');
  expect(response.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(response.headers()['content-security-policy']).toContain('sha256-');
  expect(response.headers()['content-security-policy']).not.toContain(
    "script-src 'self' 'unsafe-inline'",
  );
  expect(response.headers()['x-content-type-options']).toBe('nosniff');
  expect(response.headers()['cache-control']).not.toContain('immutable');
  const html = await response.text();
  const asset = html.match(/src="([^"]*\/_next\/static\/[^"]+\.js)"/u)?.[1];
  if (!asset) throw new Error('Missing versioned script asset');
  const assetResponse = await request.get(asset);
  expect(assetResponse.headers()['cache-control']).toContain('immutable');
  await ready(page);
  await page.getByLabel('Experiment title').fill('CSP hydration check');
  await expect(page.locator('.save-status')).toContainText('Saved locally');
  expect(errors).toEqual([]);
});
