import { expect, test } from '@playwright/test';

test('adding the site to a phone home screen uses the brand logo and short name', async ({ page, request }) => {
  await page.goto('/login');
  const icon = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href');
  const apple = await request.get(icon!);
  expect(apple.status()).toBe(200);
  expect(apple.headers()['content-type']).toContain('image/png');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', 'MyDoctor');
  // A standalone app would sign in separately and count as another device.
  await expect(page.locator('meta[name$="web-app-capable"]')).toHaveCount(0);

  const manifest = await (await request.get((await page.locator('link[rel="manifest"]').getAttribute('href'))!)).json();
  expect(manifest).toMatchObject({ short_name: 'MyDoctor', display: 'browser' });
  for (const entry of manifest.icons) expect((await request.get(entry.src)).status()).toBe(200);
});
