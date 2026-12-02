import { expect, Page, test } from '@playwright/test';

const frontendOrigin = 'http://127.0.0.1:3001';
const student = { id: 'student-progress-shield', email: 'progress@example.test', full_name: 'Progress Student', role: 'STUDENT', status: 'ACTIVE', emailVerified: true };

function endpoint(url: string) {
  const path = new URL(url).pathname;
  const marker = '/api/v1';
  const index = path.indexOf(marker);
  return index >= 0 ? path.slice(index + marker.length) || '/' : path;
}

async function mockStudentWorkspace(page: Page) {
  await page.addInitScript(() => {
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.setItem('mdp-theme', 'dark');
    localStorage.setItem('mdp-locale', 'en');
  });

  await page.route('**/*', async route => {
    const request = route.request();
    const resourceType = request.resourceType();
    if ((resourceType !== 'fetch' && resourceType !== 'xhr') || (!request.url().includes('/api/v1') && new URL(request.url()).port !== '3000')) {
      return route.fallback();
    }

    const headers = {
      'access-control-allow-origin': frontendOrigin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const respond = (body: unknown) => route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify(body) });
    const path = endpoint(request.url());

    if (path === '/auth/refresh') return respond({ access_token: 'student-progress-shield-token', user: student });
    if (path === '/auth/me') return respond(student);
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path === '/notifications') return respond({ data: [] });
    if (path === '/bundles/mine') return respond([]);
    if (path === '/dashboard/student') return respond({
      courses: [{
        id: 'course-1',
        completionPercentage: '50',
        lecturesCompleted: 3,
        totalLectures: 6,
        averageScore: null,
        course: { id: 'course-1', courseName: 'Cardiovascular Medicine', courseCode: 'CVS-301' },
      }],
      recent_attempts: [],
      questions: { attempts: 8, correct_attempts: 20, accuracy: '75', bookmarked: 3 },
      flashcards: { reviewed: 8, mastered: 5, due: 2 },
    });
    if (path.startsWith('/notebook/notes')) return respond({ data: [], page: 1, limit: 1, total: 0, total_pages: 0 });
    if (path.startsWith('/study-plan/calendar')) return respond({ from: '2026-08-11', to: '2026-09-10', data: [] });

    return respond({});
  });
}

test('student header removes gamification and keeps useful account actions accessible',async({page})=>{
 await mockStudentWorkspace(page);await page.goto('/dashboard');
 await expect(page.getByRole('heading',{name:/Your study desk/})).toBeVisible();
 await expect(page.locator('.student-progress-anchor,.forensic-watermark')).toHaveCount(0);
 await expect(page.getByRole('button',{name:/your progress|unlocked achievements/i})).toHaveCount(0);
 await page.locator('.profile-menu-trigger').click();
 await expect(page.getByRole('menu')).toBeVisible();
 await expect(page.getByRole('menuitem',{name:/settings/i})).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.getByRole('menu')).toBeHidden();
 await page.getByRole('button',{name:'0 unread notifications'}).click();
 await expect(page.getByRole('dialog',{name:'Notifications',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog',{name:'Notifications',exact:true})).toBeHidden();
});
