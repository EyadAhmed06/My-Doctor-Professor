import { expect, Page, test } from '@playwright/test';

type Role = 'STUDENT' | 'SYSTEM_ADMIN';
const pages = [
  { page: 1, text: 'Heart failure' },
  { page: 2, text: 'Reduced: ejection fraction 40% or less' },
  { page: 3, text: '' },
];
const words = [{ id: 1, time: '12:05', text: 'Remember this number' }];
const notes = {
  sections: [{
    title: 'Types',
    points: [
      { text: 'Reduced: 40% or less', slides: [2], check: false },
      { text: 'Preserved: 55% or more', slides: [2], check: true },
    ],
    words: [1],
  }],
  cards: [
    { front: 'What counts as reduced?', back: '40% or less', slides: [2], check: false },
    { front: 'Second question', back: 'Second answer', slides: [2], check: false },
  ],
  unused_slides: [1],
  picture_slides: [3],
};

async function open(page: Page, { role = 'STUDENT' as Role, enabled = true, locale = 'en', failure = null as string | null } = {}) {
  const user = { id: `helper-${role}`, email: 'helper@example.test', full_name: 'Helper Test', role, status: 'ACTIVE', emailVerified: true };
  const sent: { upload: string; asked: string[]; settings: unknown; retried: number } = { upload: '', asked: [], settings: null, retried: 0 };
  let lecture: Record<string, unknown> | null = null;
  let reads = 0;
  await page.addInitScript(value => { localStorage.setItem('mdp-theme', 'dark'); localStorage.setItem('mdp-locale', value); }, locale);
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (!(url.pathname.includes('/api/v1') || url.port === '3000')) return route.fallback();
    const headers = {
      'access-control-allow-origin': new URL(page.url()).origin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    const method = request.method();
    if (method === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const respond = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });

    if (path === '/auth/refresh') return respond({ access_token: 'helper-token', user });
    if (path === '/auth/me') return respond(user);
    if (path === '/notifications/unread/count') return respond({ count: 0 });
    if (path === '/notifications') return respond({ data: [] });
    if (path === '/lecture-helper/access') return respond({ enabled });
    if (path === '/lecture-helper/settings') {
      if (method === 'PUT') sent.settings = request.postDataJSON();
      return respond({ access: 'ADMIN', daily_lectures: 3, monthly_budget_usd: 5, ...(sent.settings as object | null), configured: true, month: { spent_usd: 1.234, lectures: 4, questions: 9 } });
    }
    if (path.startsWith('/lecture-helper') && !enabled) return respond({ message: 'The lecture helper is not open yet' }, 403);
    if (path === '/lecture-helper/lectures' && method === 'POST') {
      sent.upload = request.postDataBuffer()?.toString('utf8') ?? '';
      lecture = { id: 'one', title: 'Heart failure', status: 'PROCESSING', failure: null, can_retry: false, pages: null, words, notes: null, questions: [] };
      return respond({ id: 'one' }, 201);
    }
    if (path === '/lecture-helper/lectures') return respond({ data: lecture ? [{ ...lecture, slide_count: 3, card_count: 2, created_at: '2026-12-26T00:00:00Z' }] : [], daily_limit: 3, left_today: lecture ? 2 : 3 });
    if (path === '/lecture-helper/lectures/one/retry') {
      sent.retried += 1;
      lecture = { ...lecture, status: 'READY', failure: null, pages, notes };
      return respond({ id: 'one' }, 201);
    }
    if (path === '/lecture-helper/lectures/one/questions') {
      const { question } = request.postDataJSON() as { question: string };
      sent.asked.push(question);
      const found = !question.includes('dose');
      const item = { id: String(sent.asked.length), question, answer: { found, text: found ? 'Less than half is pushed out.' : '', slides: found ? [2] : [], words: found ? [1] : [], check: false } };
      return respond(item, 201);
    }
    if (path === '/lecture-helper/lectures/one') {
      if (method === 'DELETE') { lecture = null; return route.fulfill({ status: 204, headers }); }
      reads += 1;
      if (reads > 1 && lecture?.status === 'PROCESSING') {
        lecture = failure ? { ...lecture, status: 'FAILED', failure, can_retry: failure === 'AI_BUSY' } : { ...lecture, status: 'READY', pages, notes };
      }
      return respond(lecture);
    }
    return respond({});
  });
  await page.goto('/lecture-helper');
  return sent;
}

async function upload(page: Page) {
  await page.locator('.lh-drop input').setInputFiles({ name: 'Heart_failure.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 test') });
  await page.locator('.lh-upload button[type="submit"]').click();
}

test('a lecture becomes notes, cards and answers that lead back to its slides', async ({ page }) => {
  const sent = await open(page);
  await page.locator('.lh-drop input').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('x') });
  await expect(page.locator('.lh-error')).toHaveText('Choose the lecture as a PDF file.');
  await page.getByText('Add the doctor’s words').click();
  await page.getByRole('textbox', { name: 'Add the doctor’s words' }).fill('12:05 Remember this number');
  await upload(page);
  await expect(page.getByText('Reading your slides and writing your notes')).toBeVisible();
  expect(sent.upload).toContain('12:05 Remember this number');
  expect(sent.upload).toContain('Heart failure');

  await expect(page.getByRole('heading', { name: 'Types' })).toBeVisible();
  await expect(page.locator('.lh-doctor')).toContainText('12:05');
  await expect(page.getByText('Check this number on the slide')).toHaveCount(1);
  await expect(page.getByText('Pictures only, look at the original: slides 3')).toBeVisible();
  await page.getByRole('button', { name: 'Slide 2' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Slide 2' })).toContainText('ejection fraction 40% or less');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Flashcards' }).click();
  const knew = page.getByRole('button', { name: 'I knew it' });
  await expect(knew).toBeDisabled();
  await page.locator('.lh-card').click();
  await page.getByRole('button', { name: 'Again' }).click();
  await expect(page.locator('.lh-card')).toContainText('Second question');
  // The round is still there after a look at the notes.
  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('tab', { name: 'Flashcards' }).click();
  for (const text of ['Second question', 'What counts as reduced?']) {
    await expect(page.locator('.lh-card')).toContainText(text);
    await page.locator('.lh-card').click();
    await knew.click();
  }
  await expect(page.getByText('You knew every card.')).toBeVisible();

  await page.getByRole('tab', { name: 'Notes' }).click();
  await page.getByRole('button', { name: 'Explain this to me' }).click();
  await expect(page.getByText('Less than half is pushed out.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Ask about this lecture' }).fill('What is the dose?');
  await page.getByRole('button', { name: 'Send' }).click();
  await expect(page.getByText('This is not in your lecture, so I will not guess.')).toBeVisible();
  expect(sent.asked).toEqual(['Explain “Types” to me simply.', 'What is the dose?']);

  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.getByRole('button', { name: 'Delete lecture' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByText('No lectures yet. Your first one will appear here.')).toBeVisible();
});

test('a lecture that failed says why and can be tried again', async ({ page }) => {
  const sent = await open(page, { failure: 'AI_BUSY' });
  await upload(page);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: 'Types' })).toBeVisible();
  expect(sent.retried).toBe(1);
});

test('stays out of the menu until it opens', async ({ page }) => {
  await open(page, { enabled: false });
  await expect(page.getByRole('heading', { name: 'The lecture helper is not open yet' })).toBeVisible();
  await expect(page.locator('#product-navigation a[href="/lecture-helper"]')).toHaveCount(0);
  await expect(page.locator('.lh-upload')).toHaveCount(0);
});

test('reads right to left in Arabic', async ({ page }) => {
  await open(page, { locale: 'ar' });
  await expect(page.getByRole('heading', { name: 'مساعد محاضراتي' })).toBeVisible();
  await expect(page.locator('#product-navigation a[href="/lecture-helper"]')).toHaveCount(1);
  await upload(page);
  await expect(page.getByRole('tab', { name: 'الملاحظات' })).toBeVisible();
  await expect(page.locator('.lh-box h2')).toHaveText('Types');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});

test('an administrator decides who may use it and what it may cost', async ({ page }) => {
  const sent = await open(page, { role: 'SYSTEM_ADMIN' });
  await expect(page.getByText('This month: $1.23 spent, 4 lectures, 9 questions.')).toBeVisible();
  await page.getByLabel('Who can use it').selectOption('STUDENTS');
  await page.getByLabel('Most to spend in a month ($)').fill('12.5');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent.settings).toEqual({ access: 'STUDENTS', daily_lectures: 3, monthly_budget_usd: 12.5 });
});
