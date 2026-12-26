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
    const before = await body.evaluate(element => getComputedStyle(element).transform);
    await expect.poll(() => body.evaluate(element => getComputedStyle(element).transform)).not.toBe(before);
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
  expect(await toggle.locator('.theme-halo, .theme-sun-body').evaluateAll(parts => parts.map(part => getComputedStyle(part).animationName))).toEqual(['none', 'none']);
});

test('the page stays visible while the sky moves only by position and opacity', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('.global-theme-toggle:visible').first().click();
  await expect(page.locator('.theme-sky-moon')).toHaveCount(1);
  // Nothing covers the page: the sky holds only its three moving parts.
  expect(await page.locator('.theme-sky > *').evaluateAll(parts => parts.map(part => part.className))).toEqual(['theme-sky-back', 'theme-sky-body', 'theme-sky-front']);
  const animated = await page.evaluate(() => [...new Set(document.getAnimations()
    .filter(animation => (animation as CSSAnimation).animationName?.startsWith('mdp-sky-'))
    .flatMap(animation => (animation.effect as KeyframeEffect).getKeyframes().flatMap(frame => Object.keys(frame))))]
    .filter(key => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)).sort());
  expect(animated).toEqual(['opacity', 'transform', 'translate']);
  // The browser places the moon's layer itself; the movement must not replace that.
  const placed = await page.evaluate(() => new DOMMatrix(getComputedStyle(document.documentElement, '::view-transition-group(theme-sky-body)').transform).f);
  expect(placed).toBeGreaterThan(20);
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.theme-sky')).toHaveCount(0);
  await expect(html).not.toHaveClass(/theme-switching/);
});

test('a tap while the moon is passing ends the movement and reaches the page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const email = page.locator('input[type=email]');
  const box = (await email.boundingBox())!;
  await page.evaluate(() => document.addEventListener('click', event => {
    if ((event.target as Element).closest('input')) document.body.dataset.inputClicks = String(Number(document.body.dataset.inputClicks || 0) + 1);
  }));
  await page.locator('.global-theme-toggle:visible').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(300);
  await expect(page.locator('.theme-sky')).toHaveCount(1);
  await page.mouse.click(box.x + 20, box.y + box.height / 2);
  await expect(page.locator('.theme-sky')).toHaveCount(0, { timeout: 700 });
  await expect(email).toBeFocused();
  await expect(page.locator('body')).toHaveAttribute('data-input-clicks', '1');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
