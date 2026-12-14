import { expect, test, type Locator, type Page } from '@playwright/test';

async function ready(page: Page) {
  await page.goto('/');
  await expect(page.getByLabel('Experiment title')).toBeVisible();
}
const position = (drawer: Locator) =>
  drawer.evaluate((element) => new DOMMatrixReadOnly(getComputedStyle(element).transform).m41);

// Physical release velocity needs separate rendered samples, not coalesced events.
async function dragAcrossFrames(page: Page, from: number, to: number, y: number, frames: number) {
  for (let frame = 1; frame <= frames; frame++) {
    await page.mouse.move(from + ((to - from) * frame) / frames, y);
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
  }
}

test('mobile navigation contains keyboard focus and restores it on dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const opener = page.getByRole('button', { name: 'Open sidebar', exact: true });
  await opener.click();
  const drawer = page.getByRole('dialog', { name: 'Experiments', exact: true });
  await expect.poll(() => position(drawer)).toBeCloseTo(0, 0);
  await expect(page.locator('.main-column')).toHaveAttribute('inert', '');
  await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Reset demo data', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Close sidebar', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(page.locator('.main-column')).not.toHaveAttribute('inert', '');
  await expect
    .poll(() => page.evaluate(() => getComputedStyle(document.documentElement).overflow))
    .not.toBe('hidden');
  // A native modal opened from navigation must retain its own focus and close path.
  await opener.click();
  await page.getByRole('button', { name: 'Open templates', exact: true }).click();
  await expect(
    page.getByRole('dialog', { name: 'Experiment templates', exact: true }),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog', { name: 'Experiment templates', exact: true })).toHaveCount(
    0,
  );
  await expect(page.getByRole('button', { name: 'Open templates', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
});

test('drawer follows and reverses a drag before settling or dismissing', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  const opener = page.getByRole('button', { name: 'Open sidebar', exact: true });
  await opener.click();
  const drawer = page.locator('#experiment-navigation');
  await expect.poll(() => position(drawer)).toBeCloseTo(0, 0);
  const grip = page.locator('.drawer-grip');
  const bounds = await grip.boundingBox();
  if (!bounds) throw new Error('Missing navigation drag handle');
  const width = await drawer.evaluate((element) => element.getBoundingClientRect().width);
  const x = bounds.x + bounds.width * 0.8,
    y = bounds.y + bounds.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await dragAcrossFrames(page, x, x - 60, y, 12);
  await expect.poll(() => position(drawer)).toBeCloseTo(-60, 0);
  await dragAcrossFrames(page, x - 60, x - 24, y, 12);
  await expect.poll(() => position(drawer)).toBeCloseTo(-24, 0);
  await page.mouse.up();
  await expect.poll(() => position(drawer)).toBeCloseTo(0, 0);
  await expect(drawer).toHaveAttribute('aria-modal', 'true');
  await page.mouse.move(x, y);
  await page.mouse.down();
  // A short flick closes from less than half-width because momentum is projected.
  await dragAcrossFrames(page, x, x - 100, y, 3);
  await page.mouse.up();
  await expect(drawer).toHaveAttribute('inert', '');
  await expect.poll(() => position(drawer)).toBeCloseTo(-width, 0);
  await expect(opener).toBeFocused();
  // An opening animation can be reversed immediately; input is never locked out.
  await opener.click();
  await page.keyboard.press('Escape');
  await expect(drawer).toHaveAttribute('inert', '');
  await expect.poll(() => position(drawer)).toBeCloseTo(-width, 0);
});

test('reduced motion and higher contrast preserve feedback without moving surfaces', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce', contrast: 'more' });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await page.getByRole('button', { name: 'Open sidebar', exact: true }).click();
  const drawer = page.locator('#experiment-navigation');
  await expect.poll(() => position(drawer)).toBe(0);
  await expect(drawer).toHaveCSS('backdrop-filter', 'none');
  await page.keyboard.press('Escape');
  await expect.poll(() => position(drawer)).toBe(0);
  await expect(drawer).toHaveCSS('opacity', '0');
  const opener = page.getByRole('button', { name: 'Storage and backups', exact: true });
  await opener.click();
  const dialog = page.getByRole('dialog', { name: 'Storage and backups', exact: true });
  await expect(dialog).toBeVisible();
  await expect
    .poll(() =>
      dialog.evaluate((element) => {
        const matrix = new DOMMatrixReadOnly(getComputedStyle(element).transform);
        return { scale: matrix.a, y: matrix.m42 };
      }),
    )
    .toEqual({ scale: 1, y: 0 });
  await expect(dialog).toHaveCSS('backdrop-filter', 'none');
  // Surface padding is not a backdrop dismissal target.
  await dialog.click({ position: { x: 4, y: 4 } });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('native touch dismisses navigation and reduced transparency independently removes blur', async ({
  browser,
  browserName,
  baseURL,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Native touch injection and media emulation use Chromium CDP.',
  );
  const context = await browser.newContext({
    baseURL,
    ignoreHTTPSErrors: true,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  try {
    const page = await context.newPage();
    await ready(page);
    await page.getByRole('button', { name: 'Open sidebar', exact: true }).tap();
    const drawer = page.locator('#experiment-navigation');
    await expect.poll(() => position(drawer)).toBeCloseTo(0, 0);
    const client = await context.newCDPSession(page);
    const bounds = await page.locator('.drawer-grip').boundingBox();
    if (!bounds) throw new Error('Missing navigation drag handle');
    const x = bounds.x + bounds.width * 0.8,
      y = bounds.y + bounds.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let frame = 1; frame <= 6; frame++) {
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x - (100 * frame) / 6, y }],
      });
      await page.evaluate(
        () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
      );
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(drawer).toHaveAttribute('inert', '');
    await expect.poll(() => position(drawer)).toBeCloseTo(-260, 0);
    await client.send('Emulation.setEmulatedMedia', {
      features: [
        { name: 'prefers-reduced-transparency', value: 'reduce' },
        { name: 'prefers-contrast', value: 'no-preference' },
      ],
    });
    expect(
      await page.evaluate(() => matchMedia('(prefers-reduced-transparency: reduce)').matches),
    ).toBe(true);
    await expect(page.locator('.topbar')).toHaveCSS('backdrop-filter', 'none');
    const opener = page.getByRole('button', { name: 'Storage and backups', exact: true });
    await opener.tap();
    const dialog = page.getByRole('dialog', { name: 'Storage and backups', exact: true });
    await expect(dialog).toHaveCSS('backdrop-filter', 'none');
    await page.keyboard.press('Escape');
    await opener.tap();
    await expect(dialog).toBeVisible();
  } finally {
    await context.close();
  }
});
