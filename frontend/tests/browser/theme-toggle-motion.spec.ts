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

test('the sky moves only by transform and opacity, and leaves a clean page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-theme', 'light');
  await page.locator('.global-theme-toggle:visible').first().click();
  await expect(page.locator('.theme-sky-moon')).toHaveCount(1);
  const animated = await page.locator('.theme-sky').evaluate(sky => [...new Set(sky.getAnimations({ subtree: true })
    .flatMap(animation => (animation.effect as KeyframeEffect).getKeyframes().flatMap(frame => Object.keys(frame))))]
    .filter(key => !['offset', 'computedOffset', 'easing', 'composite'].includes(key)).sort());
  expect(animated).toEqual(['opacity', 'transform']);
  await expect(html).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('.theme-sky')).toHaveCount(0);
  await expect(html).not.toHaveClass(/theme-switching/);
});

test('the page takes clicks while the moon is still on screen', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await page.evaluate(() => {
    // Record whether the sky was still there at the moment the page took a click.
    document.addEventListener('click', event => {
      if ((event.target as Element).closest('input')) document.documentElement.dataset.skyAtClick = String(document.querySelectorAll('.theme-sky').length);
    });
    new MutationObserver((_, observer) => {
      if (!document.querySelector('.theme-sky') || document.documentElement.classList.contains('theme-switching')) return;
      observer.disconnect();
      const box = document.querySelector('input[type=email]')!.getBoundingClientRect();
      (document.elementFromPoint(box.x + 20, box.y + box.height / 2) as HTMLElement).click();
    }).observe(document.documentElement, { subtree: true, childList: true, attributes: true });
  });
  await page.locator('.global-theme-toggle:visible').first().click();
  await expect(page.locator('html')).toHaveAttribute('data-sky-at-click', '1');
  await expect(page.locator('.theme-sky')).toHaveCount(0);
});
