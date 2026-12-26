import { expect, test, type Page } from '@playwright/test';

const bundle = { id: 'bundle-1', slug: 'medical', title: 'Neurology', status: 'PUBLISHED', accessible: true };
const practice = { id: 'practice-1', title: 'Epilepsy revision', description: 'Neurology · 3 MCQs', testType: 'CUSTOM', durationMinutes: null, totalMarks: '3.00' };
const untouched = { ...practice, id: 'practice-2', title: 'Stroke revision' };
const results = [
  { attempt_id: 'attempt-2', test_id: 'practice-1', test_mode: 'TUTOR', finished_at: '2026-12-20T10:00:00Z', correct: 1, total: 3 },
  { attempt_id: 'attempt-1', test_id: 'practice-1', test_mode: 'TUTOR', finished_at: '2026-12-10T10:00:00Z', correct: 0, total: 3 },
];
const question = (id: string, answer: null | boolean) => ({
  questionId: id, displayOrder: 1,
  question: { id, questionText: `Question ${id}`, questionType: 'MCQ', explanation: `Why ${id}`, options: [{ id: `${id}-a`, optionText: 'Right option', isCorrect: true }, { id: `${id}-b`, optionText: 'Wrong option', isCorrect: false }] },
  answer: answer === null ? null : { selectedOptionId: `${id}-${answer ? 'a' : 'b'}`, isCorrect: answer },
});

async function setup(page: Page, theme: string, options: { answers?: (null | boolean)[]; failResults?: boolean; locale?: string } = {}) {
  await page.addInitScript(([mode, locale]) => { localStorage.setItem('mdp-theme', mode); localStorage.setItem('mdp-locale', locale); }, [theme, options.locale || 'en']);
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/api/v1').pop() || '/';
    const respond = (json: unknown, status = 200) => route.fulfill({ json, status });
    const user = { id: 'student-1', full_name: 'Medical Student', email: 'student@example.test', role: 'STUDENT', status: 'ACTIVE', emailVerified: true };
    if (path === '/auth/refresh') return respond({ access_token: 'test-token', user });
    if (path === '/auth/me') return respond(user);
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path.startsWith('/notifications')) return respond({ data: [], total_pages: 1 });
    if (path === '/bundles/mine') return respond([bundle]);
    if (path === '/bundles/bundle-1/content') return respond({ bundle, courses: [], past_exams: [practice, untouched] });
    if (path === '/test-launch/results') return options.failResults ? respond({ message: 'Not available' }, 500) : respond({ data: results });
    if (path.startsWith('/test-launch/')) return respond({ test: path.endsWith('practice-2') ? untouched : practice, question_count: 3, mcq_count: 3, is_final: false, timed_available: false, launch_ready: true, active_attempt: null, issues: [] });
    if (path.endsWith('/workspace-state')) return respond({ attempt: { status: 'SUBMITTED' } });
    if (path.endsWith('/review')) return respond({ attempt: { id: 'attempt-2', testId: 'practice-1', testMode: 'TUTOR', status: 'SUBMITTED', test: practice }, questions: (options.answers || [true, false, null]).map((answer, index) => question(`Q${index + 1}`, answer)) });
    return respond({});
  });
}
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);

for (const theme of ['dark', 'light']) {
  test(`an old practice opens its answers and shows only the mistakes in ${theme}`, async ({ page }) => {
    await setup(page, theme);
    await page.goto('/past-exams?bundle=bundle-1&test=practice-1');
    await expect(page.locator('.session-done')).toHaveText(['Finished · 33%']);
    const attempts = page.locator('.finished-attempts li');
    await expect(attempts).toHaveCount(2);
    await expect(attempts.first()).toContainText('1 of 3 correct');
    expect(await fits(page)).toBe(true);
    await attempts.first().getByRole('link', { name: /Review my answers/ }).click();
    await expect(page).toHaveURL(/attempt=attempt-2/);

    await expect(page.locator('.review-answer')).toHaveCount(3);
    await page.getByRole('button', { name: 'Mistakes only 1' }).click();
    await expect(page.locator('.review-answer')).toHaveCount(1);
    await expect(page.locator('.review-answer')).toContainText('2. Question Q2');
    await expect(page.locator('.review-answer')).toContainText('Right option');
    await page.getByRole('button', { name: 'Unanswered 1' }).click();
    await expect(page.locator('.review-answer')).toContainText('3. Question Q3');
    await page.getByRole('button', { name: 'All questions 3' }).click();
    await expect(page.locator('.review-answer')).toHaveCount(3);
    expect(await fits(page)).toBe(true);

    await page.locator('.exam-review-panel').getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page).toHaveURL('/past-exams?bundle=bundle-1&test=practice-1');
    await expect(page.locator('.finished-attempts')).toBeVisible();
  });
}

test('a practice that was never finished shows no results', async ({ page }) => {
  await setup(page, 'dark');
  await page.goto('/past-exams?bundle=bundle-1&test=practice-2');
  await expect(page.getByRole('heading', { name: 'Choose your mode' })).toBeVisible();
  await expect(page.locator('.finished-attempts')).toHaveCount(0);
});

test('the library still works when old results cannot be read', async ({ page }) => {
  await setup(page, 'dark', { failResults: true });
  await page.goto('/past-exams?bundle=bundle-1&test=practice-1');
  await expect(page.getByRole('heading', { name: 'Choose your mode' })).toBeVisible();
  await expect(page.locator('.finished-attempts')).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test('a perfect review says there are no mistakes', async ({ page }) => {
  await setup(page, 'light', { answers: [true, true] });
  await page.goto('/mock-exam/session?attempt=attempt-2&test=practice-1&source=past-exams');
  await page.getByRole('button', { name: 'Mistakes only 0' }).click();
  await expect(page.getByText('No mistakes here. Well done.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Unanswered/ })).toHaveCount(0);
});

test('results and filter read in Arabic', async ({ page }) => {
  await setup(page, 'dark', { locale: 'ar' });
  await page.goto('/past-exams?bundle=bundle-1&test=practice-1');
  await page.getByRole('link', { name: /مراجعة إجاباتي/ }).first().click();
  await page.getByRole('button', { name: /الأخطاء فقط/ }).click();
  await expect(page.locator('.review-answer')).toHaveCount(1);
  expect(await fits(page)).toBe(true);
});
