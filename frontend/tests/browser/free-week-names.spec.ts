import { expect, Page, test } from '@playwright/test';

const lecture = (id: string, title: string) => ({ id, title, lectureNumber: 1, question_count: 12, mcq_count: 12, flashcard_deck_count: 1, resource_count: 1, isPublished: true, topics: [{ id: `topic-${id}`, topicName: 'Basics', mcq_count: 12 }] });
const weeks = [
  { id: 'w1', weekNumber: 1, title: 'Free trial', showNumber: false, lectures: [lecture('l1', 'Sample lecture')] },
  { id: 'w2', weekNumber: 2, title: 'Midterms', showNumber: false, lectures: [lecture('l2', 'Midterm review')] },
  { id: 'w3', weekNumber: 3, title: 'Stroke', lectures: [lecture('l3', 'Ischemic stroke')] },
];

async function install(page: Page, role: 'STUDENT' | 'INSTRUCTOR', theme: 'dark' | 'light' = 'dark') {
  const saved: Array<{ method: string; path: string; body: Record<string, unknown> }> = [];
  const course = { id: 'course-1', courseCode: 'FREE1', courseName: 'Free trial', semester: { semesterNumber: 3 }, weeks: structuredClone(weeks), locked_weeks: [{ week_number: 4, title: 'Finals', showNumber: false }, { week_number: 5 }] };
  const bundle = { id: 'bundle-1', slug: 'free-trial', title: 'Free Trial', academicYear: 2, semesterNumber: 3, status: 'PUBLISHED', isFree: true, accessible: true, read_only: false };
  await page.addInitScript((value) => { localStorage.removeItem('mdp_logged_out_at'); localStorage.setItem('mdp-theme', value); localStorage.setItem('mdp-locale', 'en'); }, theme);
  await page.route('**/api/v1/**', async route => {
    const request = route.request(); const path = new URL(request.url()).pathname.split('/api/v1')[1];
    const respond = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    const user = { id: 'user-1', email: 'user@example.test', full_name: 'Test User', role, status: 'ACTIVE', emailVerified: true, current_semester: 3 };
    if (path === '/auth/refresh') return respond({ access_token: 'token', user });
    if (path === '/auth/me') return respond(user);
    if (path.startsWith('/academic/') && ['POST', 'PUT'].includes(request.method())) {
      const body = request.postDataJSON(); saved.push({ method: request.method(), path, body });
      const week = course.weeks.find(item => path.endsWith(item.id)); if (week) Object.assign(week, { title: body.title, showNumber: body.show_number });
      return respond({ id: 'w-new' });
    }
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path === '/catalog/bundles') return respond([]);
    if (path === '/bundles/mine' || path === '/bundles/managed') return respond([bundle]);
    if (path === '/bundles/bundle-1/content') return respond({ bundle, courses: [course], past_exams: [], totals: { courses: 1, weeks: 3, lectures: 3, questions: 36, flashcard_decks: 3, resources: 3, past_exams: 0 } });
    if (path === '/academic/semesters') return respond({ data: [{ id: 's3', semesterNumber: 3 }] });
    if (path === '/academic/courses') return respond({ data: [course] });
    if (path === '/academic/courses/course-1') return respond(course);
    return respond({ data: [] });
  });
  return saved;
}

for (const theme of ['dark', 'light'] as const) {
  test(`students see only the name of a freely named week in ${theme}`, async ({ page }) => {
    await install(page, 'STUDENT', theme);
    await page.goto('/assessments');
    const rows = page.locator('.academic-week');
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText('Free trial'); await expect(rows.nth(0)).not.toContainText('Week');
    await expect(rows.nth(1)).toContainText('Midterms'); await expect(rows.nth(1)).not.toContainText('Week');
    await expect(rows.nth(2)).toContainText('Week 3'); await expect(rows.nth(2)).toContainText('Stroke');
    await expect(rows.nth(3)).toContainText('Finals'); await expect(rows.nth(3)).not.toContainText('Week');
    await expect(rows.nth(4)).toContainText('Week 5');
    await rows.nth(0).evaluate(row => row.scrollIntoView({ block: 'start', behavior: 'instant' })); await page.mouse.wheel(0, -90); await page.waitForTimeout(200);
    await page.screenshot({ path: test.info().outputPath(`student-${theme}.png`) });

    await page.goto('/bundles?bundle=free-trial&tab=curriculum');
    await expect(page.getByRole('button', { name: /^Free trial\s*12 questions/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /Week 3: Stroke/ })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Finals locked' })).toBeVisible();
    await expect(page.getByText(/Week [124]\b/)).toHaveCount(0);
  });
}

test('an instructor names a week freely and keeps its order', async ({ page }) => {
  const saved = await install(page, 'INSTRUCTOR');
  await page.goto('/instructor/courses?course_id=course-1');
  await page.getByRole('button', { name: /Week 3.*Stroke/ }).click();
  await page.locator('summary').filter({ hasText: 'Week actions' }).click();
  await page.getByRole('button', { name: 'Edit week', exact: true }).click();
  const choice = page.getByRole('checkbox', { name: /Show “Week 3” with the name/ });
  await expect(choice).toBeChecked();
  await choice.uncheck(); await page.getByRole('textbox', { name: 'Name' }).fill('Revision');
  await page.screenshot({ path: test.info().outputPath('edit.png') });
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => saved.at(-1)).toMatchObject({ method: 'PUT', path: '/academic/weeks/w3', body: { title: 'Revision', show_number: false } });
  await expect(page.getByRole('heading', { name: 'Revision' })).toBeVisible();
  await expect(page.getByText(/^week 3$/i)).toHaveCount(0);

  await page.getByRole('button', { name: 'Add week' }).click();
  await expect(page.getByRole('spinbutton', { name: 'Order' })).toHaveValue('4');
  await expect(page.getByRole('checkbox', { name: /with the name/ })).not.toBeChecked();
  await page.getByRole('textbox', { name: 'Name' }).fill('Finals');
  await page.screenshot({ path: test.info().outputPath('add.png') });
  await page.getByRole('button', { name: 'Create week' }).click();
  await expect.poll(() => saved.at(-1)).toMatchObject({ method: 'POST', body: { week_number: 4, title: 'Finals', show_number: false } });
});
