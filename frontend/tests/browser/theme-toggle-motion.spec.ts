import { expect, test } from '@playwright/test';

test('a saved theme survives loading and is never replaced by the system theme', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.addInitScript(() => {
    localStorage.setItem('mdp-theme', 'light');
    const seen: string[] = [];
    (window as unknown as { seenThemes: string[] }).seenThemes = seen;
    new MutationObserver(() => seen.push(document.documentElement.dataset.theme || ''))
      .observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme'] });
  });
  await page.goto('/login');
  await expect(page.locator('.global-theme-toggle:visible').first()).toHaveAttribute('data-theme-state', 'light');
  const result = await page.evaluate(() => ({
    seen: (window as unknown as { seenThemes: string[] }).seenThemes,
    saved: localStorage.getItem('mdp-theme'),
  }));
  expect(result.seen).not.toContain('dark');
  expect(result.saved).toBe('light');
});

test('the switch saves each choice and the resting icons keep moving', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/login');
  const toggle = page.locator('.global-theme-toggle:visible').first();
  await expect(toggle).toHaveAttribute('data-theme-state', 'light');
  for (const theme of ['dark', 'light']) {
    await toggle.click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('html')).not.toHaveClass(/theme-switching/);
    await expect(page.locator('.theme-sky')).toHaveCount(0);
    const body = toggle.locator('.theme-sun-body, .theme-moon-body');
    const before = await body.evaluate(element => element.style.transform);
    await expect.poll(() => body.evaluate(element => element.style.transform)).not.toBe(before);
    expect(await page.evaluate(() => localStorage.getItem('mdp-theme'))).toBe(theme);
  }
});

test('reduced motion switches instantly and keeps the sun and moon still', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/login');
  const toggle = page.locator('.global-theme-toggle:visible').first();
  await expect(toggle).toHaveAttribute('data-theme-state', 'light');
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(400);
  expect(await toggle.locator('.theme-halo, .theme-sun-body').evaluateAll(parts => parts.map(part => part.getAttribute('style') || ''))).toEqual(['', '']);
});
