import { expect, Page, test } from '@playwright/test';

type Role = 'STUDENT' | 'SYSTEM_ADMIN';
const video = (id: string, youtube_id: string, title: string) => ({ id, youtube_id, title, channel: 'Dr A' });

async function open(page: Page, { role = 'STUDENT' as Role, enabled = true, locale = 'en', path = '/library' } = {}) {
  const user = { id: `library-${role}`, email: 'library@example.test', full_name: 'Library Test', role, status: 'ACTIVE', emailVerified: true };
  const state = { videos: [video('v1', 'abcDEF_12-3', 'Heart failure explained')], added: [] as { url: string; title?: string }[], youtube: [] as { url: string; referer?: string }[] };
  await page.addInitScript(value => { localStorage.setItem('mdp-theme', 'dark'); localStorage.setItem('mdp-locale', value); }, locale);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.hostname.endsWith('youtube-nocookie.com')) {
      state.youtube.push({ url: request.url(), referer: (await request.allHeaders()).referer });
      return route.fulfill({ contentType: 'text/html', body: '<p>player</p>' });
    }
    if (url.hostname === 'i.ytimg.com') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="9"/>' });
    if (!(url.pathname.includes('/api/v1') || url.port === '3000')) return route.fallback();
    const headers = {
      'access-control-allow-origin': new URL(page.url()).origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const api = url.pathname.replace(/^.*\/api\/v1/, '');
    const respond = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });
    const lecture = { title: 'Heart failure', lecture_number: 1, week_number: 2, week_title: null };

    if (api === '/auth/refresh') return respond({ access_token: 'library-token', user });
    if (api === '/auth/me') return respond(user);
    if (api === '/notifications/unread/count') return respond({ count: 0 });
    if (api === '/notifications') return respond({ data: [] });
    if (api === '/library/access') return respond({ enabled });
    if (api === '/library') return respond({
      can_edit: role !== 'STUDENT',
      courses: enabled ? [
        { id: 'c1', name: 'Cardiology', lectures: [{ ...lecture, id: 'one', video_count: state.videos.length }, ...(role === 'STUDENT' ? [] : [{ ...lecture, id: 'two', title: 'Empty lecture', video_count: 0 }])] },
        { id: 'c2', name: 'Renal', lectures: [{ ...lecture, id: 'three', title: 'Kidney injury', video_count: 1 }] },
      ] : [],
    });
    if (api === '/library/lectures/one/videos') {
      const body = request.postDataJSON();
      state.added.push(body);
      if (!body.title) return respond({ message: 'YouTube did not answer. Write the title yourself and try again' }, 422);
      state.videos.push(video('v2', 'zzzDEF_12-3', body.title));
      return respond(state.videos[1], 201);
    }
    if (api === '/library/videos/v2') { state.videos.pop(); return route.fulfill({ status: 204, headers }); }
    if (api === '/library/lectures/one') return respond({ ...lecture, id: 'one', course_name: 'Cardiology', can_edit: role !== 'STUDENT', videos: state.videos });
    return respond({});
  });
  await page.goto(path);
  return state;
}

test('a student finds a lecture and plays its video inside the site', async ({ page }) => {
  const state = await open(page);
  await expect(page.getByText('Free for every student')).toBeVisible();
  await page.getByRole('searchbox', { name: 'Search lectures' }).fill('kidney');
  await expect(page.getByRole('link', { name: /Kidney injury/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Heart failure/ })).toHaveCount(0);
  await page.getByRole('searchbox', { name: 'Search lectures' }).fill('');
  await page.getByRole('link', { name: /Heart failure/ }).click();
  await expect(page.getByRole('heading', { name: 'Heart failure', exact: true })).toBeVisible();
  // Nothing is asked of YouTube's player before a video is chosen.
  expect(state.youtube).toHaveLength(0);
  await expect(page.getByRole('heading', { name: 'Add a video' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Remove/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Play Heart failure explained' }).click();
  await expect(page.frameLocator('iframe[title="Heart failure explained"]').getByText('player')).toBeVisible();
  expect(state.youtube[0].url).toContain('/embed/abcDEF_12-3?');
  // YouTube shows an error instead of the video when this is missing.
  expect(state.youtube[0].referer).toBe(`${new URL(page.url()).origin}/`);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test('stays out of the menu until there is a video', async ({ page }) => {
  await open(page, { enabled: false });
  await expect(page.getByText('No videos yet')).toBeVisible();
  await expect(page.locator('a[href="/library"]')).toHaveCount(0);
});

test('an administrator adds and removes a video', async ({ page }) => {
  const state = await open(page, { role: 'SYSTEM_ADMIN' });
  await page.getByLabel('Only lectures without videos').check();
  await expect(page.getByRole('link', { name: /Empty lecture/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /Heart failure/ })).toHaveCount(0);
  await page.getByLabel('Only lectures without videos').uncheck();
  await page.getByRole('link', { name: /Heart failure/ }).click();
  await expect(page.getByRole('link', { name: 'Find videos on YouTube' })).toHaveAttribute('href', /search_query=Heart%20failure$/);
  await page.getByLabel('YouTube link').fill('https://youtu.be/zzzDEF_12-3');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('main').getByRole('alert')).toContainText('YouTube did not answer');
  await page.getByLabel(/^Title/).fill('Second video');
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Second video' })).toBeVisible();
  await expect(page.getByLabel('YouTube link')).toHaveValue('');
  expect(state.added).toEqual([{ url: 'https://youtu.be/zzzDEF_12-3' }, { url: 'https://youtu.be/zzzDEF_12-3', title: 'Second video' }]);
  await page.getByRole('button', { name: 'Remove Second video' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Second video' })).toHaveCount(0);
});

test('reads right to left in Arabic', async ({ page }) => {
  await open(page, { locale: 'ar', path: '/library?lecture=one' });
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.getByRole('link', { name: 'كل المحاضرات' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'تشغيل Heart failure explained' })).toBeVisible();
});
