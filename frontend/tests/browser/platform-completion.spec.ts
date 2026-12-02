import { expect, Page, test } from '@playwright/test';

const frontendOrigin = 'http://127.0.0.1:3001';

function endpoint(url: string) {
  const path = new URL(url).pathname;
  const marker = '/api/v1';
  const index = path.indexOf(marker);
  return index >= 0 ? path.slice(index + marker.length) || '/' : path;
}

async function authenticated(page: Page, role: 'STUDENT' | 'INSTRUCTOR' | 'SYSTEM_ADMIN' = 'STUDENT') {
  const user = {
    id: role === 'STUDENT' ? 'student-1' : role === 'INSTRUCTOR' ? 'instructor-1' : 'admin-1',
    email: `${role.toLowerCase()}@example.test`,
    full_name: role === 'STUDENT' ? 'Test Student' : role === 'INSTRUCTOR' ? 'Test Instructor' : 'Test Admin',
    role,
    status: 'ACTIVE',
    emailVerified: true,
  };
  await page.addInitScript(() => {
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_refresh_token');
    sessionStorage.removeItem('mdp_refresh_token');
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.setItem('mdp-theme', 'light');
    localStorage.setItem('mdp-locale', 'en');
  });
  return user;
}

async function routeApi(page: Page, handler: (requestEndpoint: string, method: string) => Promise<{ status?: number; body?: unknown; contentType?: string; raw?: Buffer } | null> | { status?: number; body?: unknown; contentType?: string; raw?: Buffer } | null) {
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const isApi = url.pathname.includes('/api/v1') || url.port === '3000';
    if (!isApi) return route.fallback();
    const headers = {
      'access-control-allow-origin': frontendOrigin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'cache-control': 'no-store',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const requestEndpoint = endpoint(request.url());
    if (requestEndpoint === '/auth/refresh') {
      const profile = await handler('/auth/me', 'GET');
      if (profile?.body) {
        return route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ access_token: 'platform-test-access', user: profile.body }) });
      }
    }
    const result = await handler(requestEndpoint, request.method());
    if (!result) return route.fulfill({ status: 200, headers, contentType: 'application/json', body: '{}' });
    if (result.raw) return route.fulfill({ status: result.status ?? 200, headers, contentType: result.contentType, body: result.raw });
    return route.fulfill({ status: result.status ?? 200, headers, contentType: result.contentType ?? 'application/json', body: result.body === undefined ? '' : JSON.stringify(result.body) });
  });
}

test('language switcher persists Arabic RTL and can return to English LTR without reloading', async ({ page }) => {
  await page.goto('/');
  const language = page.locator('.public-nav-language:visible');
  await expect(language).toBeVisible();
  await language.getByRole('button', { name: 'العربية' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ar');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');

  await language.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
});

test('Arabic dashboard translates dynamic learning copy instead of only changing direction', async ({ page }) => {
  const user = await authenticated(page, 'STUDENT');
  await page.addInitScript(() => localStorage.setItem('mdp-locale', 'ar'));
  await routeApi(page, async path => {
    if (path === '/auth/me') return { body: user };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    if (path === '/dashboard/student') return { body: {
      courses: [{ id: 'student-course-1', completionPercentage: '50', lecturesCompleted: 3, totalLectures: 6, averageScore: '75', course: { id: 'course-1', courseName: 'Cardiovascular Medicine', courseCode: 'CVS-301' } }],
      recent_attempts: [{ id: 'attempt-1', status: 'SUBMITTED', score: '8', submitted_at: '2026-07-28T10:00:00.000Z', test_id: 'test-1', title: 'Week 1 Cardiovascular Review', total_marks: '10', passing_marks: '5' }],
      questions: { attempts: 8, correct_attempts: 6, accuracy: '75', bookmarked: 0 },
      flashcards: { reviewed: 8, mastered: 3, due: 6 },
    } };
    if (path.startsWith('/notebook/notes')) return { body: { data: [] } };
    if (path === '/bundles/mine') return { body: [] };
    if (path === '/study-plan/calendar') return { body: { from: '2026-08-07', to: '2026-08-13', data: [] } };
    return null;
  });

  await page.goto('/dashboard');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('heading', { name: /مكتب دراستك, Test/ })).toBeVisible();
  await expect(page.getByText('التقدم السريري')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'أنشئ جلسة تدريب' })).toBeVisible();
  await expect(page.getByText('Clinical Momentum')).toHaveCount(0);
});

test('logout navigates immediately even when server revocation is slow', async ({ page }) => {
  const user = await authenticated(page, 'STUDENT');
  await routeApi(page, async (path, method) => {
    if (path === '/auth/me') return { body: user };
    if (path === '/auth/security') return { body: { sessions: [], providers: [] } };
    if (path === '/users/student-1') return { body: { ...user, fullName: 'Test Student', phoneNumber: '+201000000000', profilePictureUrl: null, gender: null, dateOfBirth: null } };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    if (path === '/auth/logout' && method === 'POST') {
      await new Promise(resolve => setTimeout(resolve, 4000));
      return { status: 204 };
    }
    if (path === '/auth/logout/browser' && method === 'POST') return { status: 204 };
    return null;
  });

  await page.goto('/settings');
  await page.locator('.profile-menu-trigger').click();
  await page.getByRole('menuitem', { name: /Log out/i }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Log out?' });
  await expect(confirmation).toBeVisible();
  const confirmButton = confirmation.getByRole('button', { name: /^Log out$/i });
  await expect(confirmButton).toBeVisible();
  await expect(confirmButton).toBeEnabled();
  // On WebKit Playwright may wait several seconds for a stationary click target.
  // Time the application's click handler and navigation, not the driver's
  // pre-click actionability wait. Other browser tests exercise pointer clicks.
  // WebKit can delay returning from page.evaluate during navigation. The
  // Playwright round-trip is not application logout time; enforce the actual
  // navigation deadline independently of when that RPC settles.
  await Promise.all([
    page.waitForURL(/\/login/, { timeout: 3500 }),
    confirmButton.evaluate(button => (button as HTMLButtonElement).click()),
  ]);
  await page.reload();
  await expect(page).toHaveURL(/\/login/);
});

test('settings exposes session security and keyboard manual navigation', async ({ page }) => {
  const user = await authenticated(page, 'STUDENT');
  let revoked = false;
  await routeApi(page, async (path, method) => {
    if (path === '/auth/me') return { body: user };
    if (path === '/users/student-1') return { body: { ...user, fullName: 'Test Student', phoneNumber: '+201000000000', profilePictureUrl: null, gender: null, dateOfBirth: null } };
    if (path === '/auth/security') return { body: { sessions: [
      { id: 'session-current', current: true, created_at: '2026-08-07T10:00:00.000Z', last_used_at: null, expires_at: '2026-08-14T10:00:00.000Z' },
      ...(revoked ? [] : [{ id: 'session-other', current: false, created_at: '2026-08-06T10:00:00.000Z', last_used_at: null, expires_at: '2026-08-13T10:00:00.000Z' }]),
    ], providers: [{ provider: 'GOOGLE', email: user.email, linked_at: '2026-08-01T10:00:00.000Z', last_used_at: null }] } };
    if (path === '/auth/sessions/revoke-others' && method === 'POST') { revoked = true; return { status: 204 }; }
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    return null;
  });

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  await expect(page.getByText('2 active · 1 other')).toBeVisible();
  await expect(page.getByText(/Linked · student@example.test/)).toBeVisible();
  await page.getByRole('button', { name: /Sign out other sessions/i }).click();
  await expect(page.getByText('1 active · 0 other')).toBeVisible();

  await page.keyboard.press('Control+/');
  await expect(page).toHaveURL(/\/shortcuts$/);
  await expect(page.getByRole('heading', { name: 'Command navigation manual' })).toBeVisible();
});

test('dark settings keeps both password fields visibly bounded', async ({ page }) => {
  const user = await authenticated(page, 'STUDENT');
  await page.addInitScript(() => localStorage.setItem('mdp-theme', 'dark'));
  await routeApi(page, async path => {
    if (path === '/auth/me') return { body: user };
    if (path === '/users/student-1') return { body: { ...user, fullName: 'Test Student', phoneNumber: '+201000000000', profilePictureUrl: null, gender: null, dateOfBirth: null } };
    if (path === '/auth/security') return { body: { sessions: [], providers: [] } };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    return null;
  });

  await page.goto('/settings');
  const currentPassword = page.locator('.settings-password-form input[autocomplete="current-password"]').first();
  const newPassword = page.locator('.settings-password-form input[autocomplete="new-password"]');
  await expect(currentPassword).toBeVisible();
  await expect(newPassword).toBeVisible();

  for (const input of [currentPassword, newPassword]) {
    const surface = await input.locator('..').evaluate(element => {
      const style = getComputedStyle(element);
      return {
        borderWidth: style.borderTopWidth,
        borderStyle: style.borderTopStyle,
        borderColor: style.borderTopColor,
        backgroundColor: style.backgroundColor,
        height: element.getBoundingClientRect().height,
      };
    });
    expect(surface.borderWidth).not.toBe('0px');
    expect(surface.borderStyle).toBe('solid');
    expect(surface.borderColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(surface.backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    expect(surface.height).toBeGreaterThanOrEqual(40);
  }
});

test('instructor can upload a managed lecture resource with progress-aware workspace', async ({ page }) => {
  const user = await authenticated(page, 'INSTRUCTOR');
  let uploaded = false;
  const resource = { id: 'resource-1', resourceName: 'Cardiac physiology notes', resourceType: 'PDF', uploadStatus: 'COMPLETED', fileSize: '120', mimeType: 'application/pdf', description: 'Lecture handout', originalFilename: 'cardiac.pdf' };
  await routeApi(page, async (path, method) => {
    if (path === '/auth/me') return { body: user };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    if (path === '/academic/courses') return { body: { data: [{ id: 'course-1', courseCode: 'MED101', courseName: 'Medicine I' }] } };
    if (path === '/academic/courses/course-1') return { body: { id: 'course-1', courseCode: 'MED101', courseName: 'Medicine I', weeks: [{ id: 'week-1', weekNumber: 1, title: 'Cardiac', lectures: [{ id: 'lecture-1', lectureNumber: 1, title: 'Cardiac cycle', isPublished: false }] }] } };
    if (path === '/academic/lectures/lecture-1/resources' && method === 'GET') return { body: uploaded ? [resource] : [] };
    if (path === '/academic/lectures/lecture-1/resources/upload' && method === 'POST') { uploaded = true; return { body: resource }; }
    return null;
  });

  await page.goto('/resources/upload');
  await expect(page.getByRole('heading', { name: 'Resource upload' })).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles({ name: 'cardiac.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%test\n') });
  await expect(page.getByRole('textbox', { name: 'Resource name' })).toHaveValue('cardiac');
  await page.getByRole('button', { name: /Upload resource/i }).click();
  await expect(page.getByText('Cardiac physiology notes')).toBeVisible();
});

test('student previews a protected managed resource through an authenticated blob URL', async ({ page }) => {
  const user = await authenticated(page, 'STUDENT');
  const bundle = { id: 'bundle-1', title: 'Clinical Foundations', slug: 'clinical-foundations', status: 'PUBLISHED' };
  const content = { courses: [{ id: 'course-1', courseCode: 'MED101', courseName: 'Medicine I', weeks: [{ id: 'week-1', weekNumber: 1, title: 'Cardiac', lectures: [{ id: 'lecture-1', lectureNumber: 1, title: 'Cardiac cycle', description: 'Core cardiac physiology.' }] }] }] };
  const resource = { id: 'resource-1', resourceName: 'Cardiac diagram', resourceType: 'IMAGE', uploadStatus: 'COMPLETED', fileUrl: '/api/v1/academic/resources/resource-1/file', description: 'Protected diagram', mimeType: 'image/png', storageKey: 'managed/lecture-1/resource-1.png', originalFilename: 'cardiac-diagram.png' };
  const onePixelPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  await routeApi(page, async path => {
    if (path === '/auth/me') return { body: user };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    if (path === '/bundles/mine') return { body: [bundle] };
    if (path === '/bundles/bundle-1/content') return { body: content };
    if (path === '/academic/lectures/lecture-1/resources') return { body: [resource] };
    if (path === '/progress/lectures/lecture-1') return { body: { studentId: user.id, lectureId: 'lecture-1', isCompleted: false, completionPercentage: '0', timeSpentMinutes: 0, lastAccessedAt: null, completedAt: null } };
    if (path === '/academic/resources/resource-1/file') return { contentType: 'image/png', raw: onePixelPng };
    return null;
  });

  await page.goto('/learn?bundle=bundle-1&course=course-1&lecture=lecture-1');
  await expect(page.getByText('Cardiac diagram')).toBeVisible();
  await page.getByRole('button', { name: /Preview/i }).click();
  const previewImage = page.locator('.resource-preview-drawer img');
  await expect(previewImage).toBeVisible();
  await expect(previewImage).toHaveAttribute('src', /^blob:/);
});
