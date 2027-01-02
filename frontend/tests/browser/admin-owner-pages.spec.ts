import { expect, Page, test } from '@playwright/test';

const admin = { id: 'admin-1', email: 'admin@example.test', full_name: 'Site Owner', role: 'SYSTEM_ADMIN', status: 'ACTIVE', emailVerified: true };
const student = {
  id: '11111111-1111-4111-8111-111111111111', full_name: 'Hana Adel', email: 'hana@example.test', role: 'STUDENT', status: 'ACTIVE',
  email_verified: true, created_at: '2026-09-01T00:00:00Z', last_studied_at: new Date(Date.now() - 20 * 86_400_000).toISOString(),
};
const quiet = { needs: { payments: 0, device_requests: 0, messages: 0, oldest_message_seconds: null }, payers: null };
const busy = { needs: { payments: 1, device_requests: 2, messages: 3, oldest_message_seconds: 180_000 }, payers: { this_month: 11, last_month_same_day: 20 } };
const segments = { students: 64, stopped: 5, never_started: 0, ends_soon: 3, instructors: 4, admins: 1, suspended: 0, deactivated: 0, unverified: 0, device_requests: 2 };

async function install(page: Page, options: { today?: object; locale?: string } = {}) {
  const calls: Array<{ method: string; path: string; query: URLSearchParams; body: unknown }> = [];
  let paid = false, told = false;
  await page.addInitScript(locale => { localStorage.setItem('mdp-locale', locale); localStorage.removeItem('mdp_logged_out_at'); }, options.locale || 'en');
  await page.route('**/api/v1/**', async route => {
    const request = route.request(), url = new URL(request.url()), path = url.pathname.split('/api/v1')[1], method = request.method();
    calls.push({ method, path, query: url.searchParams, body: request.postData() ? request.postDataJSON() : null });
    const reply = (body: unknown) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    if (path === '/auth/refresh') return reply({ access_token: 'token', user: admin });
    if (path === '/auth/me') return reply(admin);
    if (path === '/feedback') return reply({ data: [], page: 1, limit: 20, total: 3, total_pages: 1 });
    if (path === '/admin/insights/today') return reply({
      weeks: [13, 18, 21, 24, 27, 32, 30, 35].map((students, index) => ({ weeks_ago: 7 - index, starts_at: '2026-01-01', students })), segments, visitors: { today: 4, last_7_days: 31, previous_7_days: 22, total: 120, since: '2027-01-02' }, ...(options.today || busy),
    });
    if (path === '/admin/insights/segments') return reply(segments);
    if (path === '/admin/insights/payments') return reply(paid ? [] : [{ student_id: student.id, bundle_id: 'bundle-1', plan: 'FINAL', tier: null, requested_at: new Date().toISOString(), full_name: 'Ali Samir', email: 'ali@example.test', bundle_title: 'Neurology revision' }]);
    if (path === '/admin/insights/payments/confirm') { paid = true; return reply({}); }
    if (path === '/admin/insights/reminders') return reply({ sent: 5, already_reminded: 0 });
    if (path === `/admin/insights/students/${student.id}`) return reply({ last_studied_at: student.last_studied_at, answered: 80, correct: 60, favourite_course: 'Neurology', paid_at: null, devices: 1, max_devices: 2, access: [] });
    if (path === '/admin/insights/content') return reply({
      suspect_answers: [{ question_id: 'question-1', question_text: 'Which sign suggests a seizure?', answered: 42, chosen: 33, popular_option: 'Pallor', marked_correct: 'Tongue bite', lecture: 'Epilepsy', course: 'Neurology', reported_at: told ? '2026-12-01T00:00:00Z' : null }],
      empty_lectures: Array.from({ length: 7 }, (_, index) => ({ id: `lecture-${index}`, title: `Lecture ${index + 1}`, week_number: 5, course: 'Neurology' })), most_studied: [],
    });
    if (path.endsWith('/tell-doctor')) { told = true; return reply({ sent: 1 }); }
    if (path === '/admin/users') return reply({ data: [student], page: 1, limit: 20, total: 1, total_pages: 1 });
    if (path === `/admin/users/${student.id}`) return reply(student);
    if (path === '/audit-logs') {
      const answer = (id: string) => ({ id, action: 'UPDATE', description: 'PUT /api/v1/tests/attempts/a/answers SUCCEEDED', created_at: '2026-12-01T10:00:00Z', user: { id: student.id, full_name: student.full_name } });
      return reply({ data: [{ ...answer('1'), action: 'SUBMIT_TEST', description: 'POST /api/v1/tests/attempts/a/submit SUCCEEDED' }, answer('2'), answer('3'), answer('4')], total: 4, total_pages: 1 });
    }
    return reply({ data: [], count: 0 });
  });
  return calls;
}
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
}

test('today lists what is waiting and confirms a payment', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: '35 of 64 students studied in the last 7 days' })).toBeVisible();
  await expect(page.getByText('5 more than the 7 days before')).toBeVisible();
  await expect(page.getByRole('heading', { name: '11 students paid this month' })).toBeVisible();
  await expect(page.getByText('never started')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '31 people visited without signing up in the last 7 days' })).toBeVisible();
  await expect(page.getByText('120 in total since 2 Jan 2027')).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Review payments' }).click();
  const sheet = page.getByRole('dialog', { name: 'Payments to confirm' });
  await sheet.getByRole('button', { name: 'Confirm', exact: true }).click();
  await page.getByRole('alertdialog', { name: 'Did the money arrive?' }).getByRole('button', { name: 'Confirm payment' }).click();
  await expect(sheet.getByText('All payments are confirmed.')).toBeVisible();
  expect(calls.find(call => call.path === '/admin/insights/payments/confirm')?.body).toEqual({ bundle_id: 'bundle-1', student_id: student.id, plan: 'FINAL' });
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});

test('today hides payments when nobody has ever paid and says when nothing waits', async ({ page }) => {
  await install(page, { today: quiet });
  await page.goto('/admin');
  await expect(page.getByRole('heading', { name: 'Nothing is waiting for you' })).toBeVisible();
  await expect(page.getByText(/paid this month/)).toHaveCount(0);
});

test('a risk group opens its names and can be reminded', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/admin');
  await page.getByRole('link', { name: /stopped studying/ }).click();
  await expect(page.getByRole('button', { name: 'Stopped studying 5' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: /Hana Adel.*Last studied 20 days ago/ })).toBeVisible();
  expect(calls.some(call => call.path === '/admin/users' && call.query.get('segment') === 'STOPPED')).toBe(true);
  await page.getByRole('button', { name: 'Remind them' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Send reminder' }).click();
  await expect.poll(() => calls.find(call => call.path === '/admin/insights/reminders')?.body).toEqual({ segment: 'STOPPED' });
  await fits(page);
  await page.getByRole('button', { name: /Hana Adel/ }).click();
  const sheet = page.getByRole('dialog', { name: 'Hana Adel' });
  await expect(sheet.getByText('75% of 80')).toBeVisible();
  await expect(sheet.getByText('Last paid')).toHaveCount(0);
  await sheet.getByRole('link', { name: 'See everything they did' }).click();
  await expect(page).toHaveURL(new RegExp(`/admin/audit\\?user_id=${student.id}`));
  await expect(page.getByRole('heading', { name: 'Hana Adel' })).toBeVisible();
  await expect(page.getByText('answered a question, 3 times')).toBeVisible();
  await expect(page.getByText('finished a practice')).toBeVisible();
});

test('content reports a suspicious answer to the doctor', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/admin/content');
  await expect(page.getByText('33 of 42 chose “Pallor”.')).toBeVisible();
  await page.getByRole('button', { name: 'Tell the doctor' }).click();
  await expect(page.getByText(/^Doctor told/)).toBeVisible();
  expect(calls.some(call => call.path === '/admin/insights/questions/question-1/tell-doctor')).toBe(true);
  await expect(page.getByText('Lecture 7')).toHaveCount(0);
  await page.getByRole('button', { name: 'See all 7' }).click();
  await expect(page.getByText('Lecture 7')).toBeVisible();
  await expect(page.getByRole('heading', { name: /Most studied/ })).toHaveCount(0);
  await fits(page);
});

test('messages open on the ones waiting, and only the current page is highlighted', async ({ page }) => {
  const calls = await install(page);
  await page.goto('/admin/feedback');
  await expect(page.getByRole('button', { name: 'Waiting for you' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Everyone has an answer' })).toBeVisible();
  await page.getByRole('button', { name: 'Help requests' }).click();
  await expect.poll(() => calls.some(call => call.path === '/feedback' && call.query.get('channel') === 'SUPPORT' && !call.query.has('waiting'))).toBe(true);
  const phone = (page.viewportSize()?.width ?? 1920) < 1100;
  const navigation = page.getByRole('navigation', { name: phone ? 'Mobile workspace navigation' : 'Primary navigation' });
  await expect(navigation.locator('[aria-current=page]')).toHaveCount(1);
  await expect(navigation.locator('[aria-current=page]')).toContainText('Messages');
  await expect(navigation.locator('[aria-current=page]')).toContainText('3');
});

test('admin pages read right to left in Arabic', async ({ page }) => {
  await install(page, { locale: 'ar' });
  for (const [path, heading] of [['/admin', 'اليوم'], ['/admin/users', 'الأشخاص'], ['/admin/content', 'المحتوى']] as const) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
    await fits(page);
  }
});
