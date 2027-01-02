import { expect, Page, test } from '@playwright/test';

test.use({ userAgent: 'Mozilla/5.0 (Linux; Android 14) Mobile Safari/537.36' });

const student = { id: 'student-1', email: 'student@example.test', full_name: 'Test Student', role: 'STUDENT', status: 'ACTIVE', emailVerified: true };

async function install(page: Page, state: { signedIn: boolean }) {
  const visits: Array<{ visitor_id: string; has_account?: boolean }> = [];
  await page.addInitScript(() => Object.defineProperty(navigator, 'webdriver', { get: () => false }));
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/api/v1')[1];
    const reply = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/visits') { visits.push(route.request().postDataJSON()); return route.fulfill({ status: 204 }); }
    if (path === '/auth/refresh') return state.signedIn ? reply({ access_token: 'token', user: student }) : reply({ message: 'Unauthorized' }, 401);
    if (path === '/auth/me') return reply(student);
    return reply({ data: [], count: 0 });
  });
  return visits;
}

test('a visitor is counted once a day and forgotten after signing in', async ({ page }) => {
  const state = { signedIn: false };
  const visits = await install(page, state);
  const saved = (key: string) => page.evaluate(name => localStorage.getItem(name), key);
  await page.goto('/privacy');
  await expect.poll(() => saved('mdp_visitor_day')).not.toBeNull();
  const visitor = await saved('mdp_visitor');
  expect(visits).toEqual([{ visitor_id: visitor }]);
  await page.goto('/terms');
  await page.waitForLoadState('networkidle');
  expect(visits).toHaveLength(1);
  state.signedIn = true;
  await page.goto('/privacy');
  await expect.poll(() => saved('mdp_visitor')).toBe('account');
  expect(visits.slice(1)).toEqual([{ visitor_id: visitor, has_account: true }]);
  state.signedIn = false;
  await page.goto('/terms');
  await page.waitForLoadState('networkidle');
  expect(visits).toHaveLength(2);
});

test('a student whose browser signed in before is not counted as a visitor', async ({ page }) => {
  const visits = await install(page, { signedIn: false });
  await page.addInitScript(() => { indexedDB.open('mdp-device-identity', 1); });
  await page.goto('/privacy');
  await page.waitForLoadState('networkidle');
  expect(visits).toHaveLength(0);
});
