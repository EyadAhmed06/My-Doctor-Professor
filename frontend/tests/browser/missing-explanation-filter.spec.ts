import { expect, test } from '@playwright/test';

test('the missing explanations filter asks the server and shows only what it returns', async ({ page }) => {
  const queries: URLSearchParams[] = [];
  const question = (id: string, questionText: string) => ({ id, topicId: 'topic-1', questionType: 'MCQ', title: null, questionText, explanation: 'Why', difficulty: 'MEDIUM', marks: '1.00', isActive: true });
  await page.addInitScript(() => { localStorage.removeItem('mdp_logged_out_at'); localStorage.setItem('mdp-locale', 'en'); });
  await page.route('**/api/v1/**', async route => {
    const url = new URL(route.request().url()); const path = url.pathname.split('/api/v1')[1];
    const respond = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    const user = { id: 'instructor-1', email: 'instructor@example.test', full_name: 'Test Instructor', role: 'INSTRUCTOR', status: 'ACTIVE', emailVerified: true };
    if (path === '/auth/refresh') return respond({ access_token: 'token', user });
    if (path === '/auth/me') return respond(user);
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path === '/questions') {
      queries.push(url.searchParams);
      const missing = question('q2', 'One option has no explanation'); const complete = question('q1', 'Everything is explained');
      const wanted = url.searchParams.get('has_explanation');
      const data = wanted === 'false' ? [missing] : wanted === 'true' ? [complete] : [complete, missing];
      return respond({ data, total: data.length, page: 1, limit: 100, total_pages: 1 });
    }
    return respond({ data: [] });
  });
  await page.goto('/instructor/questions');
  const cards = page.locator('.role-content-card');
  await expect(cards).toHaveCount(2);
  await page.getByText('More filters').click();
  const filter = page.getByRole('combobox', { name: 'Explanations' });
  await filter.selectOption({ label: 'Missing / incomplete explanations' });
  await expect(cards).toHaveCount(1); await expect(cards).toContainText('One option has no explanation');
  expect(queries.at(-1)!.get('has_explanation')).toBe('false');
  await filter.selectOption({ label: 'Complete explanations' });
  await expect(cards).toContainText('Everything is explained');
  expect(queries.at(-1)!.get('has_explanation')).toBe('true');
});
