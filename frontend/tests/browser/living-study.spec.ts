import { expect, type Page, test } from '@playwright/test';

const attempt = '90111111-1111-4111-8111-111111111111';
const exam = '90222222-2222-4222-8222-222222222222';
const ids = (prefix: string) => ['A', 'B', 'C', 'D'].map(letter => `${prefix}-${letter}`);
const options = (prefix: string) => ids(prefix).map((id, index) => ({ id, optionText: `Option ${index + 1}`, displayOrder: index + 1, isCorrect: index === 0, explanation: null }));
const reviewed = (key: string, answer: { selectedOptionId: string; isCorrect: boolean } | null, questionType = 'MCQ') =>
  ({ questionId: key, question: { id: key, questionText: `Question ${key}`, questionType, explanation: 'Because.', options: questionType === 'MCQ' ? options(key) : [] }, answer });

// While the page streams in, a hidden copy of the section exists for a moment.
const question = '.live-question:visible';

async function student(page: Page, streak: number | 'fails', theme = 'light', locale = 'en') {
  await page.addInitScript(([theme, locale]) => { localStorage.removeItem('mdp_logged_out_at'); localStorage.setItem('mdp-theme', theme); localStorage.setItem('mdp-locale', locale); }, [theme, locale]);
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname.split('/api/v1')[1];
    const respond = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    const user = { id: 'student-1', email: 'student@example.test', full_name: 'Test Student', role: 'STUDENT', status: 'ACTIVE', emailVerified: true, current_semester: 3 };
    if (path === '/auth/refresh') return respond({ access_token: 'living-study-token', user });
    if (path === '/auth/me') return respond(user);
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path === '/bundles/mine') return respond([]);
    if (path === '/dashboard/student') return streak === 'fails' ? respond({ message: 'Unavailable' }, 500) : respond({ courses: [], clinical_momentum: { study_streak: streak } });
    if (path === `/tests/attempts/${attempt}/annotations`) return respond({ payload: {} });
    if (path === `/tests/attempts/${attempt}/workspace-state`) return respond({ attempt: { id: attempt, testId: exam, status: 'SUBMITTED' }, notes: [] });
    if (path === `/tests/attempts/${attempt}`) return respond({ id: attempt, testId: exam, status: 'SUBMITTED', testMode: 'TUTOR', test: { title: 'Cardiac practice' } });
    if (path === `/tests/attempts/${attempt}/review`) return respond({
      attempt: { id: attempt, testId: exam, status: 'SUBMITTED', testMode: 'TUTOR', test: { title: 'Cardiac practice' } },
      questions: [
        ...['q1', 'q2', 'q3'].map(key => reviewed(key, { selectedOptionId: `${key}-A`, isCorrect: true })),
        reviewed('q4', { selectedOptionId: 'q4-B', isCorrect: false }), reviewed('q5', null), reviewed('q6', null, 'ESSAY'),
      ],
    });
    return respond({ data: [] });
  });
}

test('the home page shows a question being answered, then lets the visitor try one', async ({ page }) => {
  await page.goto('/');
  const demo = page.locator(question);
  await demo.scrollIntoViewIfNeeded();
  await demo.locator('.live-question-card').evaluate(element => element.scrollIntoView({ block: 'center' }));
  await expect(demo.locator('.answer-correct')).toContainText('Right coronary artery', { timeout: 15_000 });
  await expect(demo.locator('.live-question-why p')).toContainText('inferior wall of the heart');
  await expect(demo.locator('.live-question-steps > div').last()).toContainText('Right coronary artery');
  await demo.getByRole('button', { name: 'Try one yourself' }).click();
  await expect(demo.locator('.live-question-steps > div').last()).toContainText('What do you think?');
  await expect(demo.locator('.live-question-stem')).toContainText('type 1 diabetes');
  await demo.getByRole('button', { name: /sodium bicarbonate/ }).click();
  await expect(demo.locator('.live-question-why strong')).toHaveText('Not quite');
  await expect(demo.locator('.answer-correct')).toContainText('isotonic saline');
  await expect(demo.locator('.answer-incorrect')).toContainText('bicarbonate');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
});

test('with reduced motion the sample question waits for the visitor', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const demo = page.locator(question);
  await demo.locator('.live-question-card').evaluate(element => element.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(5200);
  await expect(demo.locator('.answer-correct')).toHaveCount(0);
  await demo.getByRole('button', { name: /Right coronary artery/ }).click();
  await expect(demo.locator('.live-question-why strong')).toHaveText('Correct');
});

test('the result ring counts only multiple-choice questions', async ({ page }) => {
  await student(page, 4);
  await page.goto(`/mock-exam/session?attempt=${attempt}&test=${exam}`);
  await expect(page.getByRole('img', { name: '60% correct' })).toBeVisible();
  await expect(page.locator('.result-ring strong')).toHaveText('60%');
  await expect(page.locator('.result-summary dd')).toHaveText(['3', '1', '1']);
});

for (const [days, stage, title] of [[0, '0', 'Light your flame today'], [1, '1', '1 day'], [4, '2', '4 days in a row'], [12, '3', '12 days in a row'], [30, '4', '30 days in a row']] as const)
  test(`the study flame for ${days} days is at stage ${stage}`, async ({ page }) => {
    await student(page, days);
    await page.goto('/dashboard');
    await expect(page.locator('.study-flame')).toHaveAttribute('data-stage', stage);
    await expect(page.locator('.study-flame strong')).toHaveText(title);
  });

test('the dashboard still works when the streak cannot be read', async ({ page }) => {
  await student(page, 'fails');
  await page.goto('/dashboard');
  await expect(page.getByRole('heading', { name: /Your study desk/ })).toBeVisible();
  await expect(page.locator('.study-flame')).toHaveCount(0);
});

for (const theme of ['light', 'dark'])
  test(`the sample question sits on a dark stage in the ${theme} theme`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('mdp-theme', value), theme);
    await page.goto('/');
    const stage = page.locator(question);
    await expect(stage).toHaveCSS('background-color', 'rgb(10, 16, 38)');
    await expect(stage.locator('.live-question-stem')).toHaveCSS('color', 'rgb(247, 247, 251)');
    await expect(stage.locator('h2')).toHaveCSS('color', 'rgb(247, 247, 251)');
    expect(await page.evaluate(async () => (await document.fonts.load('600 40px "Readex Pro"', 'Aa')).length)).toBeGreaterThan(0);
  });

const wordsAhead = (page: Page) => page.locator('.is-reading mdp-word:not(.is-lit)').count();

test('the words light up as the reader scrolls, and all are lit at the end', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => wordsAhead(page)).toBeGreaterThan(100);
  const start = await wordsAhead(page);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight / 2, behavior: 'instant' }));
  await expect.poll(() => wordsAhead(page)).toBeLessThan(start * .8);
  expect(await wordsAhead(page)).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
  await expect.poll(() => wordsAhead(page), { timeout: 15_000 }).toBe(0);
});

test('with reduced motion every word is lit from the start', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator(question)).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator('mdp-word').first()).toBeAttached();
  expect(await wordsAhead(page)).toBe(0);
});

const neuronPicture = (page: Page) => page.locator('.neuron-field:visible').evaluate(async (canvas: HTMLCanvasElement) => {
  await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  return canvas.toDataURL();
});
const neuronsAreDrawn = (page: Page) => page.locator('.neuron-field:visible').evaluate((canvas: HTMLCanvasElement) =>
  canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0));

test('neurons drift behind the home page and never take a tap', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => neuronsAreDrawn(page)).toBe(true);
  const before = await neuronPicture(page);
  await expect.poll(async () => await neuronPicture(page) !== before).toBe(true);
  const field = await page.locator('.neuron-field:visible').evaluate(canvas => ({
    taps: getComputedStyle(canvas).pointerEvents, layer: getComputedStyle(canvas).zIndex, hidden: canvas.getAttribute('aria-hidden'),
    overflow: document.documentElement.scrollWidth - innerWidth,
  }));
  expect(field).toEqual({ taps: 'none', layer: '-1', hidden: 'true', overflow: expect.any(Number) });
  expect(field.overflow).toBeLessThanOrEqual(0);
});

test('with reduced motion the neurons stand still, and follow the theme', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect.poll(() => neuronsAreDrawn(page)).toBe(true);
  // The page settles (fonts, pictures) before the comparison.
  await page.waitForLoadState('networkidle');
  await expect.poll(async () => { const first = await neuronPicture(page); await page.waitForTimeout(250); return first === await neuronPicture(page); }).toBe(true);
  const before = await neuronPicture(page);
  await page.locator('.public-home .global-theme-toggle:visible').first().click();
  await expect.poll(async () => await neuronPicture(page) !== before).toBe(true);
});
