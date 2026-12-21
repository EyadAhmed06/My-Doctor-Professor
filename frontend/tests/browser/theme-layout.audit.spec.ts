import { expect, Page, test } from '@playwright/test';

type Role = 'STUDENT' | 'INSTRUCTOR' | 'SYSTEM_ADMIN';

const studentDashboard = {
  courses: [{
    id: 'progress-1', completionPercentage: '50', lecturesCompleted: 3,
    totalLectures: 6, averageScore: '75',
    course: { id: 'course-1', courseName: 'Cardiovascular Medicine', courseCode: 'CARD101' },
  }],
  recent_attempts: [{
    id: 'attempt-1', status: 'SUBMITTED', score: '15', submitted_at: '2026-08-06T10:00:00.000Z',
    test_id: 'test-1', title: 'Week 1 Cardiovascular Review', total_marks: '20', passing_marks: '10',
  }],
  questions: { attempts: 8, correct_attempts: 6, accuracy: '75', bookmarked: 1 },
  essay_cases: { solved: 2 },
  flashcards: { reviewed: 18, mastered: 9, due: 5 },
  clinical_momentum: { study_streak: 4, study_minutes: 210, completed_sessions: 12, xp: 640, level: 3, level_progress: 48 },
  weekly_activity: [{ date: '2026-08-06', questions: 8, essay_cases: 1, flashcards: 18, lectures: 1, plan_sessions: 2, total: 30 }],
  topic_mastery: [{ id: 'topic-1', course_name: 'Cardiovascular Medicine', mastery: 68, questions_attempted: 8 }],
};

const course = {
  id: 'course-1', semesterId: 'semester-1', courseCode: 'CARD101', courseName: 'Cardiovascular Medicine',
  weeks: [{
    id: 'week-1', weekNumber: 1, title: 'Cardiac foundations',
    lectures: [{ id: 'lecture-1', lectureNumber: 1, title: 'Cardiac cycle', description: 'Core cardiac physiology.', isPublished: true, topics: [{ id: 'topic-1', topicName: 'Cardiac output' }], resources: [] }],
  }],
};

const testRecord = {
  id: 'test-1', title: 'Cardiac assessment', description: 'A safe authoring preview.',
  testType: 'COURSE', courseId: 'course-1', durationMinutes: 45,
  totalMarks: '10', passingMarks: '6', isPublished: false,
  createdAt: '2026-08-06T10:00:00.000Z', updatedAt: '2026-08-06T10:00:00.000Z', course,
};

const attachedQuestions = Array.from({ length: 3 }, (_, index) => ({
  id: `test-question-${index + 1}`,
  questionId: `question-${index + 1}`,
  displayOrder: index + 1,
  marks: '1.00',
  timeLimitSeconds: null,
  question: {
    id: `question-${index + 1}`,
    questionType: 'MCQ',
    title: 'Diabetic and Hypertensive Kidney Disease',
    questionText: 'Which finding best supports the diagnosis?',
    explanation: null,
    difficulty: index === 2 ? 'HARD' : 'MEDIUM',
    marks: '1.00',
    isActive: true,
    options: [],
  },
}));

function endpointOf(url: string) {
  const pathname = new URL(url).pathname;
  const marker = '/api/v1';
  const index = pathname.indexOf(marker);
  return index >= 0 ? pathname.slice(index + marker.length) || '/' : pathname;
}

async function installApi(page: Page, role: Role, theme: 'light' | 'dark', testQuestions = attachedQuestions.slice(0, 0)) {
  await page.addInitScript(({ selectedTheme }) => {
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.removeItem('mdp_access_token');
    localStorage.setItem('mdp-theme', selectedTheme);
  }, { selectedTheme: theme });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const isApi = url.pathname.includes('/api/v1') || url.port === '3000';
    if (!isApi) return route.fallback();

    const endpoint = endpointOf(request.url());
    const headers = {
      'access-control-allow-origin': request.headers()['origin'] || 'http://127.0.0.1:3001',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const respond = (body: unknown, status = 200) => route.fulfill({
      status, headers, contentType: 'application/json', body: JSON.stringify(body),
    });

    const authenticatedUser = {
      id: role === 'STUDENT' ? 'student-1' : role === 'INSTRUCTOR' ? 'instructor-1' : 'admin-1',
      email: `${role.toLowerCase()}@example.test`,
      full_name: role === 'STUDENT' ? 'Eyad Student' : role === 'INSTRUCTOR' ? 'Doctor Instructor' : 'System Administrator',
      role, status: 'ACTIVE', emailVerified: true,
    };
    if (endpoint === '/auth/refresh') return respond({ access_token: 'browser-audit-token', user: authenticatedUser });
    if (endpoint === '/auth/me') return respond(authenticatedUser);
    if (endpoint === '/notifications/unread/count') return respond({ count: 0 });
    if (endpoint.startsWith('/notifications')) return respond({ data: [] });
    if (endpoint === '/dashboard/student') return respond(studentDashboard);
    if (endpoint === '/dashboard/instructor') return respond({
      questions: 10, tests: 1, decks: 2, attempts: 1, students: 12,
      average_score: '75', pending_essay_answers: 0,
    });
    if (endpoint === '/dashboard/admin') return respond({ users: 30, active_users: 28, audit_events: 120 });
    if (endpoint.startsWith('/notebook/notes')) return respond({ data: [] });
    if (endpoint === '/study-plan/calendar') return respond({
      from: '2026-08-07', to: '2026-08-13',
      data: [{
        id: 'plan-1', scheduledDate: '2026-08-07', itemType: 'FLASHCARDS',
        status: 'PLANNED', targetCount: 20, durationMinutes: 20,
        metadata: { title: 'Cardiac review' }, lecture: null,
      }],
    });

    if (endpoint === '/bundles/mine' || endpoint === '/bundles/managed') return respond([{
      id: 'bundle-1', title: 'Clinical Foundations', status: 'PUBLISHED', read_only: false,
    }]);
    if (endpoint === '/bundles/bundle-1/management') return respond({ bundle: { id: 'bundle-1', title: 'Clinical Foundations', status: 'PUBLISHED', isFree: true, priceAmount: null, priceCurrency: 'EGP', availableUntil: null }, courses: [{ ...course, linked: true, weeks: course.weeks.map(week => ({ ...week, linked: true })) }], tests: [], instructors: { assigned: [], available: [] }, students: { enrollments: [], available: [] } });
    if (endpoint === '/bundles/bundle-1/content') return respond({ courses: [course] });
    if (endpoint === '/academic/lectures/lecture-1/resources') return respond([{
      id: 'resource-1', resourceName: 'Cardiac cycle diagram', resourceType: 'IMAGE',
      uploadStatus: 'READY', fileUrl: 'https://example.test/cardiac-cycle.png',
      description: 'A previewable cardiac diagram.', mimeType: 'image/png',
    }]);
    if (endpoint === '/progress/lectures/lecture-1') return respond({
      studentId: 'student-1', lectureId: 'lecture-1', isCompleted: false,
      completionPercentage: '50', timeSpentMinutes: 20, lastAccessedAt: null, completedAt: null,
    });

    if (endpoint === '/tests') return respond({ data: [testRecord], total: 1, page: 1, limit: 100, total_pages: 1 });
    if (endpoint === '/academic/semesters') return respond([{ id: 'semester-1', semesterNumber: 1 }]);
    if (endpoint === '/academic/courses') return respond({ data: [course], total: 1, page: 1, limit: 100, total_pages: 1 });
    if (endpoint === '/academic/courses/course-1') return respond(course);
    if (endpoint === '/flashcards/decks') return respond({ data: [] });
    if (endpoint === '/essay-cases/courses') return respond([course]);
    if (endpoint === '/essay-cases') return respond({ weeks: [{ id: 'week-1', weekNumber: 1, title: 'Cardiac foundations', cases: [] }, { id: 'week-2', weekNumber: 2, title: 'Other week', cases: [] }] });
    if (endpoint === '/questions') return respond({ data: [], total: 0, page: 1, limit: 100, total_pages: 0 });
    if (endpoint === '/tests/test-1/questions') return respond(testQuestions);
    if (endpoint === '/tests/test-1/attempts') return respond([]);
    if (endpoint === '/tests/test-1/authoring-state') return respond({
      validation: testQuestions.length ? {
        publishable: true,
        issues: [],
        question_count: testQuestions.length,
        total_marks: testQuestions.length,
      } : {
        publishable: false,
        issues: [{ code: 'NO_QUESTIONS', severity: 'ERROR', message: 'Attach at least one active question before publishing.' }],
        question_count: 0,
        total_marks: 0,
      },
      permissions: { mutable: true, can_unpublish: false, can_delete: true, can_duplicate: true },
      activity: [{ type: 'CREATED', at: '2026-08-06T10:00:00.000Z', label: 'Assessment created' }],
    });

    return respond({});
  });
}

async function expectNoHorizontalOverflow(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
}

async function expectTheme(page: Page, theme: 'light' | 'dark') {
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  const themeState = await page.evaluate(() => ({
    body: getComputedStyle(document.body).backgroundColor,
    bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
    text: getComputedStyle(document.documentElement).getPropertyValue('--text').trim(),
  }));
  expect(themeState.body).not.toBe('rgba(0, 0, 0, 0)');
  expect(themeState.bg).not.toBe('');
  expect(themeState.text).not.toBe('');
}

for (const theme of ['light', 'dark'] as const) {
  test(`dashboard fills the workspace without card overlap in ${theme} mode`, async ({ page }) => {
    await installApi(page, 'STUDENT', theme);
    await page.goto('/dashboard');
    await expect(page.getByRole('heading', { name: /Your study desk/i })).toBeVisible();
    await expectTheme(page, theme);
    await expectNoHorizontalOverflow(page);

    const content = await page.locator('.student-home').boundingBox();
    const viewport = page.viewportSize();
    expect(content).not.toBeNull();
    expect(viewport).not.toBeNull();
    if (content && viewport) expect(content.width).toBeGreaterThan(viewport.width * .78);

    const cards = await page.locator('.student-home-lead > section').all();
    for (const card of cards) {
      const box = await card.boundingBox();
      expect(box?.width || 0).toBeGreaterThan(220);
    }
  });

  test(`study guide resource preview is usable in ${theme} mode`, async ({ page }) => {
    await installApi(page, 'STUDENT', theme);
    await page.goto('/guidelines?course=course-1&lecture=lecture-1');
    await expect(page.getByRole('heading', { name: 'Lecture resources', exact: true })).toBeVisible();
    await page.getByRole('button', { name: /Preview/i }).click();
    const drawer = page.getByRole('dialog', { name: /Preview Cardiac cycle diagram/i });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('img')).toBeVisible();
    await expectTheme(page, theme);
    await expectNoHorizontalOverflow(page);
  });

  test(`assessment validation and student preview are usable in ${theme} mode`, async ({ page }) => {
    await installApi(page, 'INSTRUCTOR', theme);
    await page.goto('/instructor/assessments');
    await expect(page.getByRole('heading', { name: 'Assessment builder' })).toBeVisible();
    await page.getByRole('navigation', { name: 'Assessment sections' }).getByRole('button', { name: /Publish checks/ }).click();
    await expect(page.getByText('Publishing is blocked')).toBeVisible();
    await expect(page.getByText('Attach at least one active question before publishing.')).toBeVisible();
    if (test.info().project.name === 'chromium-desktop' && theme === 'dark') await page.screenshot({ path: test.info().outputPath('staff-assessment-checks.png'), fullPage: true });
    await page.getByRole('button', { name: /Preview as student/i }).click();
    const preview = page.getByRole('dialog', { name: 'Student preview' });
    await expect(preview).toBeVisible();
    await expect(preview).toContainText('NON-SUBMITTING PREVIEW');
    await expectTheme(page, theme);
    await expectNoHorizontalOverflow(page);
  });
}

test('assessment question cards keep their number, copy, and controls separated on mobile', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await installApi(page, 'INSTRUCTOR', 'dark', attachedQuestions);
  await page.goto('/instructor/assessments');

  const cards = page.locator('.assessment-question-stack .draggable-question');
  await expect(cards).toHaveCount(attachedQuestions.length);
  await expect(cards.first().getByText('Diabetic and Hypertensive Kidney Disease')).toBeVisible();

  for (const width of [360, 412]) {
    await page.setViewportSize({ width, height: 915 });
    for (let index = 0; index < attachedQuestions.length; index += 1) {
      const card = cards.nth(index);
      await card.scrollIntoViewIfNeeded();
      await expect(card).toBeVisible();
      const layout = await card.evaluate((element) => {
        const number = element.querySelector<HTMLElement>('.assessment-question-select')!;
        const copy = element.querySelector<HTMLElement>('.assessment-question-copy')!;
        const actions = element.querySelector<HTMLElement>('.question-order-actions')!;
        const cardBox = element.getBoundingClientRect();
        const numberBox = number.getBoundingClientRect();
        const copyBox = copy.getBoundingClientRect();
        const actionsBox = actions.getBoundingClientRect();
        return {
          numberRight: numberBox.right,
          copyLeft: copyBox.left,
          copyBottom: copyBox.bottom,
          actionsTop: actionsBox.top,
          actionsRight: actionsBox.right,
          cardRight: cardBox.right,
          actionsBottom: actionsBox.bottom,
          cardBottom: cardBox.bottom,
          fitsWidth: element.scrollWidth <= element.clientWidth + 1,
        };
      });
      expect(layout.copyLeft).toBeGreaterThanOrEqual(layout.numberRight + 8);
      expect(layout.actionsTop).toBeGreaterThanOrEqual(layout.copyBottom + 7);
      expect(layout.actionsRight).toBeLessThanOrEqual(layout.cardRight - 10);
      expect(layout.actionsBottom).toBeLessThanOrEqual(layout.cardBottom - 10);
      expect(layout.fitsWidth).toBe(true);
    }
    await expectNoHorizontalOverflow(page);
  }
});

test('instructor identities open a lecture and preserve context across content tools', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/instructor/courses');
  await expect(page.getByRole('navigation',{name:'Teaching library'})).toBeVisible();
  const clearance=await page.locator('.teaching-global-library').evaluate(element=>{
    const workspace=element.closest('main')!;const links=element.querySelectorAll('a');
    return workspace.getBoundingClientRect().bottom-links[links.length-1].getBoundingClientRect().bottom;
  });
  expect(clearance).toBeGreaterThanOrEqual(23);
  await page.screenshot({path:test.info().outputPath('instructor-directory.png'),fullPage:true});
  await page.getByRole('button', { name: /Cardiovascular Medicine.*Explore curriculum/ }).click();
  await page.getByRole('button', { name: /Week 1.*Cardiac foundations/ }).click();
  await page.getByRole('button', { name: 'Cardiac cycle Published', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Lecture workspace' })).toBeVisible();
  const types=page.getByRole('navigation',{name:'Teaching content types'});
  for(const name of ['Question bank','Essay cases','Flashcards','Resources']){
    const link=types.getByRole('link',{name,exact:true});await expect(link).toBeVisible();
    expect(new URL(await link.getAttribute('href')||'', 'http://127.0.0.1:3001').searchParams.get('course_id')).toBe('course-1');
  }
  await expectNoHorizontalOverflow(page);
  if (test.info().project.name === 'chromium-desktop') await page.screenshot({ path: test.info().outputPath('instructor-connected-desktop.png'), fullPage: true });
  await page.getByRole('navigation', { name: 'Related teaching content' }).getByRole('link', { name: /MCQs & essays/ }).click();
  await expect(page.getByRole('heading', { name: 'Question bank', exact: true })).toBeVisible();
  await page.screenshot({path:test.info().outputPath('instructor-content.png'),fullPage:true});
  await expect(page.getByRole('combobox', { name: 'Course', exact: true }).first()).toHaveValue('course-1');
  await expect(page.getByRole('combobox', { name: 'Lecture', exact: true }).first()).toHaveValue('lecture-1');
  await page.locator('.teaching-context-bar .teaching-return').click();
  await expect(page.getByRole('region', { name: 'Lecture workspace' })).toBeVisible();
  await page.getByRole('button', { name: 'Index', exact: true }).click();
  await expect(page.getByRole('table')).toContainText('Cardiac cycle');
  await expectNoHorizontalOverflow(page);
});

test('resource upload keeps product controls styled on a direct load', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/resources/upload');
  await expect(page.getByRole('heading', { name: 'Resource upload' })).toBeVisible();

  const panel = page.locator('.resource-upload-layout > .pp-panel').first();
  const input = page.locator('.resource-upload-fields input');
  const button = page.locator('.resource-upload-form .pp-button');
  await expect(panel).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
  await expect(panel).not.toHaveCSS('border-top-width', '0px');
  await expect(input).not.toHaveCSS('border-top-width', '0px');
  await expect(button).toHaveCSS('display', /^(inline-flex|flex)$/);
  await expectNoHorizontalOverflow(page);
});

test('mobile workspace menu keeps essential tools reachable', async ({ page }) => {
  test.skip((page.viewportSize()?.width || 1280) > 820, 'Mobile navigation contract');
  await installApi(page, 'STUDENT', 'light');
  await page.goto('/guidelines?course=course-1&lecture=lecture-1');
  await expect(page.getByRole('heading', { name: 'Lecture resources', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Open menu' }).click();
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  await expect(navigation).toBeVisible();
  await expect(navigation.getByRole('link', { name: 'My Learning', exact: true })).toBeVisible();
  await navigation.locator('summary').filter({hasText:'Practice'}).click();
  await expect(navigation.getByRole('link', { name: 'Mock Exams', exact: true })).toBeVisible();
  await expect(navigation.getByRole('link', {name:/Analytics|Notifications|Study Guides/})).toHaveCount(0);
  await expect(page.getByRole('button', {name:/Achievements|Progress/,exact:true})).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test('mobile profile menu opens as a readable action panel', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await installApi(page, 'STUDENT', 'dark');
  await page.goto('/notifications');

  const trigger = page.locator('.profile-menu-trigger');
  await expect(trigger).toBeVisible();
  await trigger.click();

  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  await expect(menu.getByText('Eyad Student', { exact: true })).toBeVisible();
  await expect(menu.getByText('student@example.test', { exact: true })).toBeVisible();
  await expect(menu.getByText('Theme', { exact: true })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Settings' })).toBeVisible();
  await expect(menu.getByRole('menuitem', { name: 'Log out' })).toBeVisible();

  for (const width of [360, 412, 820]) {
    await page.setViewportSize({ width, height: 915 });
    const layout = await menu.evaluate(element => {
      const box = element.getBoundingClientRect();
      return {
        height: box.height,
        left: box.left,
        right: box.right,
        width: box.width,
        viewportWidth: window.innerWidth,
        fitsContent: element.scrollHeight <= element.clientHeight + 1,
      };
    });
    expect(layout.height).toBeGreaterThanOrEqual(180);
    expect(layout.width).toBeGreaterThanOrEqual(width - 28);
    expect(layout.left).toBeGreaterThanOrEqual(8);
    expect(layout.right).toBeLessThanOrEqual(layout.viewportWidth - 8);
    expect(layout.fitsContent).toBe(true);
    await expectNoHorizontalOverflow(page);
  }
});

test('administrator navigation is limited to operational tools', async ({ page }) => {
  await installApi(page, 'SYSTEM_ADMIN', 'light');
  await page.goto('/admin');
  const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
  const menu = page.getByRole('button', { name: 'Open menu' });
  if ((page.viewportSize()?.width ?? 1920) <= 1180) {
    await expect(menu).toBeVisible();
    await menu.click();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(navigation).toBeVisible();
  for (const [label, href] of [['Overview', '/admin'], ['Users', '/admin/users'], ['Audit', '/admin/audit'], ['Settings', '/settings']] as const) {
    const link = navigation.getByRole('link', { name: label, exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', href);
  }
  for (const label of ['Academics', 'Resources', 'Questions', 'Assessments', 'Flashcards', 'Bundles']) {
    await expect(navigation.getByRole('link', { name: label, exact: true })).toHaveCount(0);
  }
  await expect(page.getByRole('link', { name: 'User administration' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Audit trail' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Academic structure' })).toHaveCount(0);

  for (const restrictedPath of [
    '/admin/academics',
    '/admin/questions',
    '/admin/assessments',
    '/admin/flashcards',
    '/bundles',
    '/resources/upload',
  ]) {
    await page.goto(restrictedPath);
    await expect(page).toHaveURL(/\/admin$/);
  }
});

test('course studio submits lecture edits and keeps delete conflicts visible', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  let updated: unknown;
  await page.route('**/academic/lectures/lecture-1', async route => {
    const method = route.request().method();
    if (method === 'PUT') {
      updated = route.request().postDataJSON();
      return route.fulfill({ json: updated as object });
    }
    if (method === 'DELETE') return route.fulfill({ status: 409, json: { message: 'Lecture contains topics' } });
    return route.fallback();
  });
  await page.goto('/instructor/courses?course_id=course-1&week_id=week-1&lecture_id=lecture-1');
  await page.locator('summary').filter({ hasText: 'Lecture actions' }).click();
  await page.getByRole('button', { name: 'Edit lecture', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit lecture' });
  await editor.getByLabel('Name', { exact: true }).fill('Cardiac physiology');
  await editor.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(() => updated).toMatchObject({ title: 'Cardiac physiology' });
  await page.getByRole('button', { name: 'Delete lecture', exact: true }).click();
  const deletion = page.getByRole('dialog', { name: 'Delete lecture?' });
  await deletion.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(deletion.getByRole('alert')).toContainText('Lecture contains topics');
});

test('bundle membership leads into the shared curriculum without losing bundle context', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'light');
  await page.goto('/bundles');
  await page.getByRole('button', { name: /Clinical Foundations/ }).click();
  await page.getByRole('link', { name: /Cardiovascular Medicine.*Open curriculum/ }).click();
  await expect(page.getByRole('heading', { name: 'Cardiovascular Medicine', exact: true })).toBeVisible();
  await expect(page).toHaveURL(/bundle_id=bundle-1/);
  await page.getByRole('button', { name: /Week 1.*Cardiac foundations/ }).click();
  await page.getByRole('button', { name: 'Cardiac cycle Published', exact: true }).click();
  await page.getByRole('navigation', { name: 'Related teaching content' }).getByRole('link', { name: /Resources/ }).click();
  await expect(page.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue('course-1');
  await expect(page.getByRole('combobox', { name: 'Lecture', exact: true })).toHaveValue('lecture-1');
  await expectNoHorizontalOverflow(page);
});

test('changing an ancestor clears child context and browser back restores it', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/instructor/courses?course_id=course-1&week_id=week-1&lecture_id=lecture-1');
  await expect(page.getByRole('region', { name: 'Lecture workspace' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Teaching location' }).getByRole('link', { name: 'Cardiovascular Medicine', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Lecture workspace' })).toHaveCount(0);
  await expect(page).not.toHaveURL(/lecture_id/);
  await page.goBack();
  await expect(page.getByRole('region', { name: 'Lecture workspace' })).toBeVisible();
});

test('lecture context initializes a new deck and cases stay at week scope', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/instructor/courses?course_id=course-1&week_id=week-1&lecture_id=lecture-1');
  const related = page.getByRole('navigation', { name: 'Related teaching content' });
  await related.getByRole('link', { name: /Flashcards/ }).click();
  await page.getByRole('button', { name: 'New deck', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create flashcard deck' });
  await expect(dialog.getByRole('combobox', { name: 'Academic scope', exact: true })).toHaveValue('LECTURE');
  await expect(dialog.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue('course-1');
  await expect(dialog.getByRole('combobox', { name: 'Week', exact: true })).toHaveValue('week-1');
  await expect(dialog.getByRole('combobox', { name: 'Lecture', exact: true })).toHaveValue('lecture-1');
  await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.locator('.teaching-context-bar .teaching-return').click();
  await page.getByRole('navigation', { name: 'Related teaching content' }).getByRole('link', { name: /Essay cases/ }).click();
  await expect(page).toHaveURL(/week_id=week-1/);
  await expect(page).not.toHaveURL(/lecture_id/);
  await expect(page.getByRole('heading', { name: 'Week 1 · Cardiac foundations', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Other week/ })).toHaveCount(0);
});

test('academic creation dialog traps keyboard focus and restores its trigger', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'light');
  await page.goto('/instructor/courses?teaching_context=1');
  const trigger = page.getByRole('button', { name: 'New course', exact: true });
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'New course', exact: true });
  await expect(dialog.getByRole('combobox', { name: 'Semester', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Close dialog', exact: true })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(dialog.getByRole('button', { name: 'Create course', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test('instructor directory keeps bottom clearance and compact student-style navigation', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.route('**/academic/courses?*', route => route.fulfill({ json: { data: Array.from({ length: 12 }, (_, i) => ({ ...course, id: `course-${i + 1}`, courseName: `${['Cardiovascular Medicine', 'Anatomy', 'Neurology', 'Histology'][i % 4]} ${i + 1}` })), total: 12 } }));
  await page.goto('/instructor/courses');
  await expect(page.getByRole('region', { name: 'Courses', exact: true }).getByRole('button')).toHaveCount(12);
  const library = page.getByRole('navigation', { name: 'Teaching library' });
  await expect(library.getByRole('link')).toHaveCount(6);
  await library.scrollIntoViewIfNeeded();
  const bottomGap = await library.evaluate(node => document.documentElement.scrollHeight - (node.getBoundingClientRect().bottom + scrollY));
  expect(bottomGap).toBeGreaterThanOrEqual(23);
  expect(bottomGap).toBeLessThanOrEqual(40);
  await expectNoHorizontalOverflow(page);
  if ((page.viewportSize()?.width || 0) <= 760) {
    await expect(page.locator('.pp-topbar')).toHaveCSS('height', '70px');
    await expect(page.locator('.pp-search-command')).toHaveCSS('width', '40px');
  }
  if ((page.viewportSize()?.width || 0) >= 1181) {
    const navigation = page.getByRole('navigation', { name: 'Primary navigation' });
    await expect(navigation.locator(':scope > a:visible, :scope > details:visible')).toHaveCount(5);
    await expect(page.locator('.pp-topbar')).toHaveCSS('height', '80px');
    const boxes = await navigation.locator(':scope > a:visible, :scope > details:visible').evaluateAll(nodes => nodes.map(node => { const b = node.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, height: b.height }; }));
    expect(boxes.every(box => box.height >= 44)).toBe(true);
    expect(Math.max(...boxes.map(box => (box.top + box.bottom) / 2)) - Math.min(...boxes.map(box => (box.top + box.bottom) / 2))).toBeLessThan(3);
    await expect(navigation.locator(':scope > a > svg:visible')).toHaveCount(0);
    await expect(page.locator('.pp-search-command > span')).toBeHidden();
  }
  if (test.info().project.name === 'chromium-desktop') await page.screenshot({ path: test.info().outputPath('refined-course-directory.png'), fullPage: true });
});

test('lecture resources open in place and keep the selected teaching destination', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/instructor/courses');
  await expect(page.getByRole('navigation',{name:'Teaching library'})).toBeVisible();
  const clearance=await page.locator('.teaching-global-library').evaluate(element=>{
    const workspace=element.closest('main')!;const links=element.querySelectorAll('a');
    return workspace.getBoundingClientRect().bottom-links[links.length-1].getBoundingClientRect().bottom;
  });
  expect(clearance).toBeGreaterThanOrEqual(23);
  await page.screenshot({path:test.info().outputPath('instructor-directory.png'),fullPage:true});
  await page.getByRole('button', { name: /Cardiovascular Medicine.*Explore curriculum/ }).click();
  await page.getByRole('button', { name: /Week 1.*Cardiac foundations/ }).click();
  await page.getByRole('button', { name: 'Cardiac cycle Published', exact: true }).click();
  await page.getByRole('navigation', { name: 'Related teaching content' }).getByRole('link', { name: /Resources/ }).click();
  const manager = page.getByRole('region', { name: 'Lecture resource manager' });
  await expect(manager).toBeVisible();
  await expect(page).toHaveURL(/\/instructor\/courses\?/);
  await expect(manager.getByRole('combobox', { name: 'Course', exact: true })).toHaveValue('course-1');
  await expect(manager.getByRole('combobox', { name: 'Week', exact: true })).toHaveValue('week-1');
  await expect(manager.getByRole('combobox', { name: 'Lecture', exact: true })).toHaveValue('lecture-1');
  await manager.locator('input[type=file]').setInputFiles({ name: 'cardiac-handout.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\npreview\n') });
  await expect(manager.getByRole('textbox', { name: 'Resource name' })).toHaveValue('cardiac-handout');
  await expect(manager.getByRole('link', { name: 'Preview file' })).toHaveAttribute('href', /^blob:/);
  await expectNoHorizontalOverflow(page);
  if (test.info().project.name === 'chromium-desktop') {
    await manager.locator('.resource-managed-list article').first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath('refined-lecture-resources.png'), fullPage: true });
  }
  await page.getByRole('button', { name: 'Close lecture resources' }).click();
  await expect(manager).not.toBeVisible();
  await page.getByRole('navigation', { name: 'Related teaching content' }).getByRole('link', { name: /Resources/ }).click();
  await expect(manager.getByRole('textbox', { name: 'Resource name' })).toHaveValue('cardiac-handout');
});

test('bundle builder previews paid access, preserves errors and opens saved draft setup', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  let rejectSave = true;
  let body: Record<string, unknown> | null = null;
  await page.route('**/api/v1/bundles', async route => {
    if (route.request().method() !== 'POST') return route.fallback();
    body = route.request().postDataJSON();
    return route.fulfill({ status: rejectSave ? 409 : 201, json: rejectSave ? { message: 'Choose a unique bundle link.' } : { id: 'bundle-1' } });
  });
  await page.route('**/bundles/bundle-1/management', route => route.fulfill({ json: {
    bundle: { id: 'bundle-1', title: 'Cardiac essentials', status: 'DRAFT', isFree: false, priceAmount: '250', priceCurrency: 'EGP', availableUntil: null },
    courses: [], tests: [], instructors: { assigned: [], available: [] }, students: { enrollments: [], available: [] },
  } }));
  await page.goto('/bundles?create=1');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Cardiac essentials');
  await page.getByRole('radio', { name: /Paid access/ }).check();
  await page.getByRole('spinbutton', { name: 'Price', exact: true }).fill('250');
  const preview = page.getByRole('complementary', { name: 'Bundle preview' });
  await expect(preview.getByRole('heading', { name: 'Cardiac essentials' })).toBeVisible();
  await expect(preview).toContainText('EGP 250');
  await expectNoHorizontalOverflow(page);
  if (test.info().project.name === 'chromium-desktop') await page.screenshot({ path: test.info().outputPath('refined-bundle-builder.png'), fullPage: true });
  await page.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Choose a unique bundle link.' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Title', exact: true })).toHaveValue('Cardiac essentials');
  expect(body).toMatchObject({ title: 'Cardiac essentials', slug: 'cardiac-essentials', is_free: false, price_amount: 250, price_currency: 'EGP' });
  rejectSave = false;
  await page.getByRole('button', { name: 'Create draft', exact: true }).click();
  await expect(page).toHaveURL(url => url.pathname === '/bundles' && url.searchParams.get('bundle_id') === 'bundle-1' && url.searchParams.get('manage') === '1');
  await expect(page.getByRole('navigation', { name: 'Bundle sections' }).getByRole('button', { name: 'Settings', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

for (const role of ['INSTRUCTOR', 'SYSTEM_ADMIN'] as const) {
  test(`${role} has no Help, achievement controls or reward notifications`, async ({ page }) => {
    await installApi(page, role, 'dark');
    await page.goto(role === 'INSTRUCTOR' ? '/instructor/courses' : '/admin');
    await expect(page.locator('.pp-topbar')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open contextual help' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /unlocked achievements/i })).toHaveCount(0);
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog', { name: 'Workspace help' })).toHaveCount(0);
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('mdp:achievement', { detail: { id: 'retired-reward', title: 'Retired reward', description: 'Must stay absent', points: 20 } })));
    await expect(page.locator('.phase5-achievement,.phase5-milestone-list,.phase5-achievement-drawer')).toHaveCount(0);
    await expect(page.getByText('Retired reward', { exact: true })).toHaveCount(0);
    await expectNoHorizontalOverflow(page);
  });
}

test('essay workbench changes weeks without rendering a long empty-week stack', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  await page.goto('/instructor/essay-cases');
  const weeks = page.getByRole('navigation', { name: 'Essay case weeks' });
  await expect(weeks.getByRole('button')).toHaveCount(2);
  await expect(page.getByRole('heading', { name: 'Week 1 · Cardiac foundations' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Week 2 · Other week' })).toHaveCount(0);
  await weeks.getByRole('button', { name: /Week 2/ }).click();
  await expect(page.getByRole('heading', { name: 'Week 2 · Other week' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Week 1 · Cardiac foundations' })).toHaveCount(0);
  if (test.info().project.name === 'chromium-desktop') await page.screenshot({ path: test.info().outputPath('staff-essay-workbench.png'), fullPage: true });
  await page.getByRole('button', { name: 'New case in Week 2' }).click();
  await expect(page.getByRole('heading', { name: 'Create case' })).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('bundle sections bound long lists, retain unsaved access settings and preserve scope', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  const managedCourses = Array.from({ length: 28 }, (_, i) => ({ id: `managed-${i}`, courseCode: `MD${i}`, courseName: `Teaching course ${String(i).padStart(2, '0')}`, linked: i < 14, weeks: [{ id: `managed-week-${i}`, weekNumber: 1, title: 'Foundations', linked: true }] }));
  const enrolled = Array.from({ length: 31 }, (_, i) => ({ id: `enrollment-${i}`, student: { id: `learner-${i}`, fullName: `Learner ${String(i).padStart(2, '0')}`, email: `learner-${i}@example.test`, forensicCode: `CODE${i}` }, status: 'ACTIVE', paymentStatus: 'PAID', access_status: 'ACTIVE', accessible: true, read_only: false, enrolled_at: '2026-01-01', expires_at: null }));
  await page.route('**/bundles/bundle-1/management', route => route.fulfill({ json: {
    bundle: { id: 'bundle-1', title: 'Clinical Foundations', status: 'PUBLISHED', isFree: false, priceAmount: '250', priceCurrency: 'EGP', availableUntil: null },
    courses: managedCourses, tests: Array.from({ length: 17 }, (_, i) => ({ id: `linked-test-${i}`, title: `Linked assessment ${i}`, testType: 'COURSE', linked: true })),
    instructors: { assigned: [], available: [] }, students: { enrollments: enrolled, available: [] },
  } }));
  await page.goto('/bundles?teaching_context=1&bundle_id=bundle-1');
  const sections = page.getByRole('navigation', { name: 'Bundle sections' });
  await expect(sections.getByRole('button')).toHaveCount(5);
  const tabBoxes=await sections.getByRole('button').evaluateAll(nodes=>nodes.map(node=>{const b=node.getBoundingClientRect();return {x:b.x,y:b.y,right:b.right,bottom:b.bottom,width:b.width,height:b.height,scroll:node.scrollWidth,client:node.clientWidth};}));
  for(let i=0;i<tabBoxes.length;i++){expect(tabBoxes[i].height).toBeGreaterThanOrEqual(44);expect(tabBoxes[i].scroll).toBeLessThanOrEqual(tabBoxes[i].client+1);for(let j=i+1;j<tabBoxes.length;j++){const a=tabBoxes[i],b=tabBoxes[j];expect(a.right<=b.x+1||b.right<=a.x+1||a.bottom<=b.y+1||b.bottom<=a.y+1).toBe(true);}}
  await page.screenshot({path:test.info().outputPath('bundle-sections-mobile.png')});
  await expect(page.getByRole('region', { name: 'Bundle overview' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Curriculum composition' })).toBeHidden();
  await expect(page.locator('.staff-bundle-outline>a')).toHaveCount(4);
  await sections.getByRole('button', { name: 'Curriculum', exact: true }).click();
  await expect(page.locator('.bundle-manage-course:visible')).toHaveCount(12);
  await expect(page.getByLabel('Planned week count for Teaching course 00')).toBeHidden();
  await page.getByRole('button', { name: 'Weeks & plan', exact: true }).first().click();
  await expect(page.getByLabel('Planned week count for Teaching course 00')).toBeVisible();
  await page.getByLabel('Find course', { exact: true }).fill('course 13');
  await expect(page.locator('.bundle-manage-course:visible')).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Open curriculum', exact: true })).toHaveAttribute('href', /bundle_id=bundle-1&course_id=managed-13/);
  await sections.getByRole('button', { name: 'Students', exact: true }).click();
  await expect(page.locator('.role-table tbody tr:visible')).toHaveCount(15);
  await page.getByLabel('Find student', { exact: true }).fill('learner-30@');
  await expect(page.locator('.role-table tbody tr:visible')).toHaveCount(1);
  await expect(page.locator('.role-table tbody')).toContainText('Learner 30');
  await sections.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByLabel('Bundle price', { exact: true }).fill('375');
  await sections.getByRole('button', { name: 'Assessments', exact: true }).click();
  await expect(page.locator('.bundle-manage-list:visible>article')).toHaveCount(12);
  await page.getByLabel('Find assessment', { exact: true }).fill('assessment 16');
  await expect(page.locator('.bundle-manage-list:visible>article')).toHaveCount(1);
  await sections.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page.getByLabel('Bundle price', { exact: true })).toHaveValue('375');
  await expect(page.getByRole('button', { name: 'Delete bundle permanently' })).toBeHidden();
  await expect(page).toHaveURL(/bundle_view=settings/);
  await expectNoHorizontalOverflow(page);
  await sections.getByRole('button', { name: 'Overview', exact: true }).click();
  if (['chromium-desktop', 'chromium-mobile'].includes(test.info().project.name)) await page.screenshot({ path: test.info().outputPath('staff-bundle-overview.png'), fullPage: true });
});

test('essay cases move between weeks with retained ordering and keyboard controls', async ({ page }) => {
  await installApi(page, 'INSTRUCTOR', 'dark');
  const caseRecord = { id: 'case-1', weekId: 'week-1', displayOrder: 1, title: 'Cardiac case', stem: 'Case details', section: null, isPublished: false, questions: [] };
  const curriculum = { course_id: 'course-1', weeks: [{ id: 'week-1', weekNumber: 1, title: 'Foundations', cases: [caseRecord] }, { id: 'week-2', weekNumber: 2, title: 'Clinical', cases: [] as typeof caseRecord[] }] };
  let moves = 0;
  await page.route('**/essay-cases?course_id=*', route => route.fulfill({ json: curriculum }));
  await page.route('**/essay-cases/order', async route => {
    const body = route.request().postDataJSON();
    expect(body).toMatchObject({ course_id: 'course-1', items: [{ case_id: 'case-1', week_id: moves % 2 === 0 ? 'week-2' : 'week-1', display_order: 1 }] });
    const target = body.items[0].week_id;
    curriculum.weeks.forEach(week => { week.cases = week.id === target ? [{ ...caseRecord, weekId: target }] : []; });
    moves++;
    await route.fulfill({ json: curriculum });
  });
  await page.goto('/instructor/essay-cases');
  await page.getByRole('button', { name: 'Move case to next week', exact: true }).click();
  await expect.poll(() => moves).toBe(1);
  const weeks = page.getByRole('navigation', { name: 'Essay case weeks' });
  await weeks.getByRole('button', { name: /Week 2/ }).click();
  await expect(page.locator('.case-summary')).toContainText('Cardiac case');
  await page.getByRole('button', { name: 'Move case to previous week', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => moves).toBe(2);
  await weeks.getByRole('button', { name: /Week 1/ }).click();
  await expect(page.locator('.case-summary')).toContainText('Cardiac case');
  if (test.info().project.name === 'chromium-desktop') {
    await page.locator('.instructor-case-list article').dragTo(weeks.getByRole('button', { name: /Week 2/ }));
    await expect.poll(() => moves).toBe(3);
    await weeks.getByRole('button', { name: /Week 2/ }).click();
    await expect(page.locator('.case-summary')).toContainText('Cardiac case');
  }
  await expectNoHorizontalOverflow(page);
});

for (const role of ['STUDENT', 'INSTRUCTOR'] as const) {
  test(`${role} mobile drawer presents identity, active destination and working tools`, async ({page})=>{
    await page.setViewportSize({width:390,height:844});
    await installApi(page,role,'dark');
    await page.goto(role==='STUDENT'?'/dashboard':'/instructor/courses');
    await page.getByRole('button',{name:'Open menu',exact:true}).click();
    const nav=page.locator('#product-navigation');
    await expect(nav.locator('.pp-drawer-heading')).toContainText(role==='STUDENT'?'Eyad Student':'Doctor Instructor');
    await expect(nav.locator(':scope > a[aria-current=page]')).toHaveCount(1);
    await expect(nav.locator(':scope > a .pp-nav-icon').first()).toBeVisible();
    await expect(nav.getByRole('link',{name:'Settings',exact:true})).toBeVisible();
    await expect(nav.getByRole('button',{name:'Close menu',exact:true})).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(nav.getByRole('link',{name:'Settings',exact:true})).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('button',{name:'Close menu',exact:true})).toBeFocused();
    await page.screenshot({path:test.info().outputPath(`${role.toLowerCase()}-mobile-menu.png`)});
    await page.keyboard.press('Escape');
    await expect(page.getByRole('button',{name:'Open menu',exact:true})).toHaveAttribute('aria-expanded','false');
    await expect(page.getByRole('button',{name:'Open menu',exact:true})).toBeFocused();
    await expectNoHorizontalOverflow(page);
  });
}

test('eight semesters remain selectable on a narrow phone without overlapping labels',async({page})=>{
  await page.setViewportSize({width:360,height:740});
  await installApi(page,'INSTRUCTOR','dark');
  await page.route('**/academic/semesters',route=>route.fulfill({json:Array.from({length:8},(_,i)=>({id:`semester-${i+1}`,semesterNumber:i+1}))}));
  await page.goto('/instructor/courses');
  const semester=page.locator('#teaching-semester');
  await expect(semester.locator('option')).toHaveCount(9);
  await expect(semester).toBeVisible();
  await expect(semester).toHaveCSS('appearance', 'none');
  await expect(semester).toHaveCSS('color-scheme', 'dark');
  await expect(page.locator('.teaching-semester-strip')).toBeHidden();
  await semester.selectOption('semester-8');
  await expect(semester).toHaveValue('semester-8');
  await expect(page).toHaveURL(/semester_id=semester-8/);
  await semester.selectOption('');
  await page.screenshot({path:test.info().outputPath('eight-semesters-mobile.png'),fullPage:true});
  await page.evaluate(() => document.documentElement.dataset.theme = 'light');
  await expect(semester).toHaveCSS('color-scheme', 'light');
  await expect(semester).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test('new course keeps bundle choices across searches and submits them together', async ({page}) => {
  await installApi(page, 'INSTRUCTOR', 'light');
  await page.route('**/bundles/managed', route => route.fulfill({json: [
    ...Array.from({length: 6}, (_, i) => ({id: 'b'+i, title: 'Bundle '+i, semesterNumber: 1, status: 'DRAFT', can_add_course: true})),
    {id: 'other', title: 'Read only', status: 'PUBLISHED', can_add_course: false},
  ]}));
  await page.route('**/academic/semesters/semester-1/courses', route => route.fulfill({json: {id: 'course-1'}}));
  await page.goto('/instructor/courses?teaching_context=1');
  await page.getByRole('button', {name:'New course', exact:true}).click();
  const dialog = page.getByRole('dialog', {name:'New course'});
  await dialog.getByRole('combobox', {name:'Semester', exact:true}).selectOption('semester-1');
  await dialog.getByLabel('Course name').fill('Anatomy');
  await dialog.getByLabel('Course code').fill('ANA');
  await dialog.getByLabel('URL name').fill('anatomy');
  await expect(dialog.getByRole('checkbox')).toHaveCount(6);
  await dialog.getByRole('checkbox', {name:/Bundle 0/}).check();
  await dialog.getByRole('searchbox').fill('Bundle 5');
  await dialog.getByRole('checkbox').check();
  await expect(dialog.getByText('Add to bundles (2 selected)')).toBeVisible();
  expect(await dialog.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  const creation = page.waitForRequest('**/academic/semesters/semester-1/courses');
  await dialog.getByRole('button', {name:'Create course'}).click();
  expect((await creation).postDataJSON()).toMatchObject({course_name:'Anatomy', bundle_ids:['b0','b5']});
  await expect(dialog).toHaveCount(0);
});
