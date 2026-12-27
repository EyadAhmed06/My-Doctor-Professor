import { expect, Page, test } from '@playwright/test';

const frontendOrigin = 'http://127.0.0.1:3001';
const attemptId = '11111111-1111-4111-8111-111111111111';
const testId = '22222222-2222-4222-8222-222222222222';
const q1 = '33333333-3333-4333-8333-333333333331';
const q2 = '33333333-3333-4333-8333-333333333332';
const optionA = '44444444-4444-4444-8444-444444444441';
const optionB = '44444444-4444-4444-8444-444444444442';
const optionC = '44444444-4444-4444-8444-444444444443';
const optionD = '44444444-4444-4444-8444-444444444444';
const optionE = '44444444-4444-4444-8444-444444444445';

const student = {
  id: 'student-1',
  email: 'student@example.test',
  full_name: 'Assessment Test Student',
  role: 'STUDENT',
  status: 'ACTIVE',
  emailVerified: true,
};

const questions = [
  {
    questionId: q1,
    displayOrder: 1,
    marks: '1.00',
    question: {
      id: q1,
      questionText: 'A patient with exertional chest pressure that resolves with rest most likely has which diagnosis?',
      questionType: 'MCQ',
      options: [
        { id: optionA, optionText: 'Stable angina', displayOrder: 1 },
        { id: optionB, optionText: 'Acute pericarditis', displayOrder: 2 },
        { id: optionC, optionText: 'Aortic dissection', displayOrder: 3 },
        { id: optionD, optionText: 'Pulmonary embolism', displayOrder: 4 },
        { id: optionE, optionText: 'Costochondritis', displayOrder: 5 },
      ],
    },
  },
  {
    questionId: q2,
    displayOrder: 2,
    marks: '1.00',
    question: {
      id: q2,
      questionText: 'Which intervention best reduces long-term cardiovascular risk?',
      questionType: 'MCQ',
      options: [
        { id: '55555555-5555-4555-8555-555555555551', optionText: 'Risk-factor modification', displayOrder: 1 },
        { id: '55555555-5555-4555-8555-555555555552', optionText: 'Bed rest', displayOrder: 2 },
        { id: '55555555-5555-4555-8555-555555555553', optionText: 'Routine oxygen', displayOrder: 3 },
        { id: '55555555-5555-4555-8555-555555555554', optionText: 'Empiric antibiotics', displayOrder: 4 },
        { id: '55555555-5555-4555-8555-555555555555', optionText: 'Daily imaging', displayOrder: 5 },
      ],
    },
  },
];

function apiEndpoint(requestUrl: string) {
  const pathname = new URL(requestUrl).pathname;
  const marker = '/api/v1';
  const markerIndex = pathname.indexOf(marker);
  return markerIndex >= 0 ? pathname.slice(markerIndex + marker.length) || '/' : pathname;
}

async function installAssessmentMock(page: Page, mode: 'TUTOR' | 'TIMED', deadline: string | null = null) {
  const savedAnswers = new Map<string, string>();
  let submitted = false;
  let submissionCount = 0;
  let savedNote = '';
  const flags = new Set<string>();
  let annotationRevision = 0;
  let dropAnnotationReply = false;
  let annotationLimit = Infinity;
  let annotations: Record<string, unknown> = {};


  await page.addInitScript(() => {
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.setItem('mdp-theme', 'light');
    localStorage.setItem('mdp-locale', 'en');
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const endpoint = apiEndpoint(request.url());
    const resourceType = request.resourceType();
    const isDataRequest = resourceType === 'fetch' || resourceType === 'xhr';
    if (!isDataRequest || (!request.url().includes('/api/v1') && new URL(request.url()).port !== '3000')) {
      await route.fallback();
      return;
    }

    const headers = {
      'access-control-allow-origin': frontendOrigin,
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const respond = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });

    if (endpoint === '/auth/refresh') return respond({ access_token: 'assessment-browser-token', user: student });
    if (endpoint === '/auth/me') return respond(student);
    if (endpoint === '/notifications/unread/count') return respond({ count: 0 });
    if (endpoint.startsWith('/notifications?')) return respond({ data: [] });
    if (endpoint === `/tests/attempts/${attemptId}/workspace-state`) {
      return respond({
        attempt: {
          id: attemptId,
          testId,
          testMode: mode,
          status: submitted ? 'SUBMITTED' : 'IN_PROGRESS',
          deadline,
          startedAt: new Date(Date.now() - 30_000).toISOString(),
          test: { title: mode === 'TUTOR' ? 'Tutor Practice' : 'Timed Mock Exam', durationMinutes: mode === 'TIMED' ? 90 : null, testType: 'COURSE' },
        },
        answers: [...savedAnswers.entries()].map(([questionId, selectedOptionId]) => ({ questionId, selectedOptionId })),
        flagged_question_ids: [...flags],
        notes: savedNote ? [{ question_id: q1, note: savedNote }] : [],
      });
    }
    if (endpoint === `/tests/attempts/${attemptId}/annotations`) {
      if (request.method() === 'GET') return respond({ payload: annotations, revision: annotationRevision });
      if (request.method() === 'PUT') {
        const body = request.postDataJSON() as { payload: Record<string, unknown>; revision: number };
        if ((request.postData() || '').length > annotationLimit) return respond({ message: 'request entity too large' }, 413);
        if (body.revision !== annotationRevision) return respond({ message: 'Revision conflict' }, 409);
        annotations = body.payload;
        annotationRevision += 1;
        // Stored, but the page never hears back.
        if (dropAnnotationReply) { dropAnnotationReply = false; return; }
        return respond({ revision: annotationRevision });
      }
    }
    if (endpoint === `/tests/${testId}/questions`) return respond(questions);
    if (endpoint === `/tests/attempts/${attemptId}/answers/${q1}` && request.method() === 'PUT') {
      const body = request.postDataJSON() as { selected_option_id: string };
      savedAnswers.set(q1, body.selected_option_id);
      if (mode === 'TUTOR') {
        const correct = body.selected_option_id === optionA;
        return respond({ questionId: q1, selectedOptionId: body.selected_option_id, isCorrect: correct, explanation: 'Exertional pressure relieved by rest is the classic presentation of stable angina.' });
      }
      return respond({ questionId: q1, selectedOptionId: body.selected_option_id });
    }
    if (endpoint === `/tests/attempts/${attemptId}/answers/${q2}` && request.method() === 'PUT') {
      const body = request.postDataJSON() as { selected_option_id: string };
      savedAnswers.set(q2, body.selected_option_id);
      return respond({ questionId: q2, selectedOptionId: body.selected_option_id, isCorrect: true, explanation: 'Risk-factor modification reduces long-term cardiovascular risk.' });
    }
    if (endpoint === `/tests/attempts/${attemptId}/flags/${q1}`) {
      if (request.method() === 'DELETE') flags.delete(q1);
      else flags.add(q1);
      return respond({});
    }
    if (endpoint === `/tests/attempts/${attemptId}/notes/${q1}`) {
      if (request.method() === 'DELETE') savedNote = '';
      else savedNote = String((request.postDataJSON() as { note?: string }).note || '');
      return respond({});
    }
    if (endpoint === `/tests/attempts/${attemptId}/submit` && request.method() === 'POST') {
      submissionCount += 1;
      submitted = true;
      return respond({ id: attemptId, status: 'SUBMITTED' });
    }
    if (endpoint === `/tests/attempts/${attemptId}/review`) {
      const selectedOptionId = savedAnswers.get(q1) || null;
      return respond({
        attempt: { id: attemptId, testId, testMode: mode, status: 'SUBMITTED', deadline, test: { title: mode === 'TUTOR' ? 'Tutor Practice' : 'Timed Mock Exam' } },
        questions: [{
          ...questions[0],
          question: {
            ...questions[0].question,
            explanation: 'Exertional pressure relieved by rest is the classic presentation of stable angina.',
            options: questions[0].question.options.map((option) => ({ ...option, isCorrect: option.id === optionA })),
          },
          answer: selectedOptionId ? { selectedOptionId, isCorrect: selectedOptionId === optionA } : null,
        }],
      });
    }

    return respond({});
  });

  return {
    getAnnotationRevision: () => annotationRevision,
    dropNextAnnotationReply: () => { dropAnnotationReply = true; },
    limitAnnotations: (bytes: number) => { annotationLimit = bytes; },
    getSavedNote: () => savedNote,
    isFlagged: () => flags.has(q1),
    getSubmissionCount: () => submissionCount,
  };
}

test('assessment waits for its entry status check before mounting the interactive workspace', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  let reads = 0;
  let releaseCheck!: () => void;
  const entryCheck = new Promise<void>(resolve => { releaseCheck = resolve; });
  await page.route(`**/tests/attempts/${attemptId}/workspace-state`, async route => {
    reads += 1;
    if (reads === 1) await entryCheck;
    await route.fallback();
  });
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  try {
    await expect(page.getByText('Restoring assessment session…', { exact: true })).toBeVisible();
    // Flush browser frames/effects while the entry response is held, without
    // guessing a network delay or allowing a speculative workspace read.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    expect(reads).toBe(1);
    await expect(page.locator('.exam-question-card')).toHaveCount(0);
  } finally {
    releaseCheck();
  }
  await expect(page.locator('.exam-question-card h1')).toContainText('exertional chest pressure');
  expect(reads).toBe(2); // One entry check, then one active-workspace hydration.
  await page.getByRole('button', { name: /^Question 2, unanswered$/ }).click();
  await expect(page.locator('.exam-question-card h1')).toContainText('long-term cardiovascular risk');
});

async function highlightFirstWords(page: Page) {
  const stem = page.locator('.exam-question-stem-text');
  await stem.evaluate((element) => {
    const textNode = element.firstChild;
    if (!textNode) throw new Error('Question stem has no text node');
    const range = document.createRange();
    range.setStart(textNode, 0);
    range.setEnd(textNode, Math.min(14, textNode.textContent?.length || 0));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  });
}

test('highlighter captures delayed native touch-style selection without mouseup', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await page.getByRole('button', { name: 'Highlighter', exact: true }).click();
  const stem = page.locator('.exam-question-stem-text');
  await stem.evaluate((element) => {
    const node = element.firstChild;
    if (!node) throw new Error('Missing question text');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, Math.min(12, node.textContent?.length || 0));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await expect(stem.locator('mark')).toHaveCount(1, { timeout: 5000 });
  const option = page.locator('.exam-option-highlight-text').first();
  await option.evaluate((element) => {
    const node = element.firstChild;
    if (!node) throw new Error('Missing option text');
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, Math.min(8, node.textContent?.length || 0));
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    document.dispatchEvent(new Event('selectionchange'));
  });
  await expect(option.locator('mark')).toHaveCount(1, { timeout: 5000 });
});

test('Tutor mode supports highlighter, strike-out, flags, notes, labs, and immediate explanations', async ({ page }) => {
  test.setTimeout(90_000); // WebKit touch interactions and full workflow exceed the global 45s budget.
  const state = await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);

  await expect(page.getByText('Tutor Practice')).toBeVisible();
  const overview=page.getByRole('button',{name:/Session overview/});
  if ((page.viewportSize()?.width||0)<=900) await overview.click();
  await expect(page.getByText('Explanations appear after your answer is saved.')).toBeVisible();
  if ((page.viewportSize()?.width||0)<=900) await overview.click();

  const highlighter = page.getByRole('button', { name: 'Highlighter', exact: true });
  await highlighter.click();
  await expect(highlighter).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.exam-tool-hint')).toContainText('Highlighter active');
  await highlightFirstWords(page);
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);

  await highlighter.click();
  await expect(highlighter).toHaveAttribute('aria-pressed', 'false');
  const strikeOut = page.getByRole('button', { name: /Strike out$/i }).first();
  await strikeOut.click();
  await expect(strikeOut).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('radio').nth(2).click();
  await expect(page.locator('.exam-answer-row').nth(2)).toHaveClass(/struck/);
  await expect(page.locator('.exam-number-grid button').first()).not.toHaveClass(/(^|\s)answered(\s|$)/);
  await strikeOut.click();
  await expect(strikeOut).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: /^Flag$/ }).click();
  await expect.poll(state.isFlagged).toBe(true);

  await page.getByRole('button', { name: /Notes/i }).click();
  const note = page.getByPlaceholder('Save a private note for this question…');
  await note.fill('Review coronary perfusion physiology.');
  await page.getByRole('button', { name: /Save note/i }).click();
  await expect.poll(state.getSavedNote).toBe('Review coronary perfusion physiology.');


  await page.getByRole('radio').nth(1).click();
  await page.getByRole('button', { name: 'High', exact: true }).click();
  await expect(page.locator('.exam-answer-row').nth(1)).toHaveClass(/answer-incorrect/);
  const explanation = page.locator('.tutor-explanation');
  await expect(explanation).toContainText('Incorrect');
  await expect(explanation).toContainText('classic presentation of stable angina');
  await expect(page.getByRole('radio').nth(0)).toBeDisabled();

  await page.getByRole('button', { name: 'More question actions' }).click();
  await expect(page.getByRole('menuitem', { name: 'Clear highlights' })).toBeEnabled();
  await page.getByRole('menuitem', { name: 'Clear highlights' }).click();
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(0);
});

test('highlight survives refresh before delayed server autosave completes', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await page.getByRole('button', { name: 'Highlighter', exact: true }).click();
  await highlightFirstWords(page);
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
  // The browser leaves before the normal 650ms server debounce finishes.
  // Recovery must not depend on an already completed remote save.
  await page.reload();
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
  await expect(page.getByText('Annotations saved')).toBeVisible({ timeout: 10000 });
  await page.reload();
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
});

test('highlight and pen drawings survive a full page reload via the annotation API', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await page.getByRole('button', { name: 'Highlighter', exact: true }).click();
  await highlightFirstWords(page);
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
  await page.getByRole('button', { name: 'Highlighter', exact: true }).click();
  await page.getByRole('button', { name: /^Pen$/ }).click();
  const surface = page.locator('.exam-annotation-surface');
  await surface.scrollIntoViewIfNeeded();
  const box = await surface.boundingBox();
  if (!box) throw new Error('Pen surface missing');
  await page.mouse.move(box.x + 25, box.y + 25);
  await page.mouse.down();
  await page.mouse.move(box.x + 70, box.y + 30, { steps: 4 });
  const savedDrawing = page.waitForResponse(response =>
    response.url().includes(`/tests/attempts/${attemptId}/annotations`) &&
    response.request().method() === 'PUT' && response.ok() &&
    Boolean((response.request().postDataJSON() as { payload?: { drawings?: Record<string, unknown[]> } }).payload?.drawings?.[q1]?.length),
  );
  await page.mouse.up();
  await expect(page.locator('.exam-pen-layer polyline')).toHaveCount(1);
  await savedDrawing;
  await expect(page.getByText('Annotations saved')).toBeVisible({ timeout: 10000 });
  await page.reload();
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
  await expect(page.locator('.exam-pen-layer polyline')).toHaveCount(1);
});

test('unsaved question notes recover after a refresh and autosave to the account', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  const note = page.getByPlaceholder('Save a private note for this question…');
  await note.fill('Remember this reasoning even if the tab refreshes.');
  const saved = page.waitForResponse(response =>
    response.url().includes(`/tests/attempts/${attemptId}/notes/${q1}`)
      && response.request().method() === 'PUT' && response.ok(),
  );
  // Reload before the debounce finishes: the draft must survive locally.
  await page.reload();
  await expect(page.getByPlaceholder('Save a private note for this question…'))
    .toHaveValue('Remember this reasoning even if the tab refreshes.');
  await saved;
  await page.reload();
  await expect(page.getByPlaceholder('Save a private note for this question…'))
    .toHaveValue('Remember this reasoning even if the tab refreshes.');
});

test('Pen preserves every selected colour while a stroke grows', async ({ page }) => {
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);

  await page.getByRole('button', { name: /^Pen$/ }).click();
  const surface = page.locator('.exam-annotation-surface');
  for (const [index, color] of ['blue', 'green', 'black', 'red'].entries()) {
    const colourButton = page.getByRole('button', { name: `${color} pen` });
    await colourButton.click();
    await expect(colourButton).toHaveAttribute('aria-pressed', 'true');

    await surface.scrollIntoViewIfNeeded();
    const box = await surface.boundingBox();
    if (!box) throw new Error('Pen drawing surface is not visible');
    const y = box.y + 24 + index * 16;
    await page.mouse.move(box.x + 24, y);
    await page.mouse.down();
    await page.mouse.move(box.x + 70, y + 4, { steps: 4 });
    await page.mouse.up();

    await expect(page.locator('.exam-pen-layer polyline').nth(index)).toHaveAttribute('stroke', color);
  }
});

test('Timed mode hides live explanations, uses the countdown controls, and reveals explanations after submission', async ({ page }) => {
  const deadline = new Date(Date.now() + 5 * 60_000).toISOString();
  await installAssessmentMock(page, 'TIMED', deadline);
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=past-exams`);

  await expect(page.getByText('Timed Mock Exam')).toBeVisible();
  if ((page.viewportSize()?.width||0)<=900) await page.getByRole('button',{name:/Session overview/}).click();
  await expect(page.getByText(/Explanations are hidden during the exam/i)).toBeVisible();
  await expect(page.locator('.exam-time-cell b')).not.toContainText('Untimed');

  await page.getByRole('button', { name: /^Hide$/ }).click();
  await expect(page.locator('.overview-time strong')).toHaveText('••:••:••');
  await page.getByRole('button', { name: /^Show$/ }).click();
  await expect(page.locator('.overview-time strong')).not.toHaveText('••:••:••');

  await page.getByRole('radio').nth(1).click();
  await page.getByRole('button', { name: 'High', exact: true }).click();
  await expect(page.locator('.exam-answer-row').nth(1)).toHaveClass(/selected/);
  await expect(page.locator('.tutor-explanation')).toHaveCount(0);

  page.once('dialog', async (dialog) => dialog.accept());
  const submit = page.getByRole('button', { name: 'Submit exam' });
  if (await submit.isVisible()) await submit.click();
  else await page.locator('.exam-session-footer .end').evaluate((element: HTMLButtonElement) => element.click());

  await expect(page.getByRole('heading', { name: 'Timed Mock Exam' })).toBeVisible();
  await expect(page.locator('.review-answer')).toContainText('Incorrect');
  await expect(page.locator('.review-answer')).toContainText('Your answer: Acute pericarditis');
  await expect(page.locator('.review-answer')).toContainText('Correct answer: Stable angina');
  await expect(page.locator('.review-explanation')).toContainText('classic presentation of stable angina');
});

test('Timed mode auto-submits an expired attempt and opens review', async ({ page }) => {
  const mock = await installAssessmentMock(page, 'TIMED', new Date(Date.now() - 1_000).toISOString());
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=past-exams`);
  await expect(page.getByRole('heading', { name: 'Timed Mock Exam' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText(/Detailed explanations are shown below/i)).toBeVisible();
  expect(mock.getSubmissionCount()).toBe(1);
});

test('student exam actions remain readable and within a phone viewport', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await installAssessmentMock(page, 'TUTOR');
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  const next = page.locator('.exam-session-footer .next');
  await expect(next).toBeVisible();
  const geometry = await next.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { fontSize: parseFloat(getComputedStyle(element).fontSize), height: rect.height, right: rect.right };
  });
  expect(geometry.fontSize).toBeGreaterThanOrEqual(13);
  expect(geometry.height).toBeGreaterThanOrEqual(44);
  expect(geometry.right).toBeLessThanOrEqual(360);
});

for (const mode of ['TUTOR', 'TIMED'] as const) {
  test(`mobile ${mode.toLowerCase()} sessions show the question grid and allow direct navigation`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await installAssessmentMock(page, mode, mode === 'TIMED' ? new Date(Date.now() + 20 * 60_000).toISOString() : null);
    await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=${mode === 'TIMED' ? 'past-exams' : 'rounds'}`);

    const navigator = page.locator('.exam-navigator-card');
    await expect(navigator).toBeVisible();
    await expect(navigator.getByRole('button', { name: /^Question 1, unanswered$/ })).toBeVisible();
    await navigator.getByRole('button', { name: /^Question 2, unanswered$/ }).click();
    await expect(page.locator('.exam-question-card h1')).toContainText('long-term cardiovascular risk');
    await expect(navigator.getByRole('button', { name: /^Question 2, unanswered$/ })).toHaveClass(/current/);
    await navigator.getByRole('button', { name: /^Question 1, unanswered$/ }).click();
    await expect(page.locator('.exam-question-card h1')).toContainText('exertional chest pressure');
  });
}

for (const mode of ['TUTOR','TIMED'] as const) {
  test(`${mode} mobile session starts with the question and collapses secondary statistics`,async({page})=>{
    await page.setViewportSize({width:390,height:844});
    await installAssessmentMock(page,mode,mode==='TIMED'?new Date(Date.now()+300000).toISOString():null);
    await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
    await expect(page.locator('#exam-active-question')).toBeVisible();
    await expect(page.locator('.exam-session-footer')).toHaveCSS('position','fixed');
    const footer=await page.locator('.exam-session-footer').boundingBox();
    expect(footer!.y+footer!.height).toBeLessThanOrEqual(845);
    await expect(page.getByRole('button',{name:mode==='TUTOR'?'End practice':'Submit exam',exact:true})).toBeInViewport();
    const question=await page.locator('#exam-active-question').boundingBox();
    const navigator=await page.locator('.exam-navigator-card').boundingBox();
    expect(question!.y).toBeLessThan(navigator!.y);
    const summary=page.getByRole('button',{name:/Session overview/});
    await expect(summary).toHaveAttribute('aria-expanded','false');
    await expect(page.locator('.overview-lock')).toBeHidden();
    await page.screenshot({path:test.info().outputPath(`${mode.toLowerCase()}-mobile-question.png`),fullPage:true});
    await summary.click();
    await expect(summary).toHaveAttribute('aria-expanded','true');
    await expect(page.locator('.overview-lock')).toBeVisible();
    await expect(page.locator('.overview-legend')).toBeHidden();
    await page.screenshot({path:test.info().outputPath(`${mode.toLowerCase()}-mobile-summary.png`)});
    await summary.click();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}

test('annotations are reported saved when a refresh cut off the reply to the save', async ({ page }) => {
  const state = await installAssessmentMock(page, 'TUTOR');
  state.dropNextAnnotationReply();
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await page.getByRole('button', { name: 'Highlighter', exact: true }).click();
  await highlightFirstWords(page);
  await expect.poll(state.getAnnotationRevision).toBe(1);
  await page.reload();
  await expect(page.locator('.exam-question-stem-text mark')).toHaveCount(1);
  await expect(page.getByText('Annotations saved')).toBeVisible();
});

// A tablet pen records hundreds of points a second, each with 13 decimals.
async function storeLongPenSession(page: Page) {
  const wavy = (offset: number) => ({ color: 'red', points: Array.from({ length: 700 }, (_, i) => ({ x: 100.1234567890123 + i / 1.0101010101, y: offset + 0.1234567890123 + Math.sin(i / 40) * 12 })) });
  const drawings = { [q1]: Array.from({ length: 8 }, (_, i) => wavy(80 + i * 90)), [q2]: [wavy(300)] };
  const size = JSON.stringify(drawings).length;
  await page.addInitScript(([key, payload]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, payload);
  }, [`mdp:assessment-annotations:${student.id}:${attemptId}`, JSON.stringify({ dirty: true, payload: { highlights: {}, struck: {}, drawings } })]);
  return size;
}

test('a long pen session that was too large to save is saved and the exam can end', async ({ page }) => {
  const state = await installAssessmentMock(page, 'TIMED');
  state.limitAnnotations(100 * 1024);
  expect(await storeLongPenSession(page)).toBeGreaterThan(250 * 1024);
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await expect(page.locator('.exam-pen-layer polyline')).toHaveCount(8);
  await expect(page.getByText('Annotations saved')).toBeVisible();
  const points = await page.locator('.exam-pen-layer polyline').first().getAttribute('points');
  expect(points!.split(' ').length).toBeGreaterThan(10);
  expect(points!.split(' ').length).toBeLessThan(120);
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  await expect.poll(state.getSubmissionCount).toBe(1);
});

test('pen marks the server refuses never keep an exam from being submitted', async ({ page }) => {
  const state = await installAssessmentMock(page, 'TIMED');
  state.limitAnnotations(10);
  await storeLongPenSession(page);
  const asked: string[] = [];
  page.on('dialog', async dialog => { asked.push(dialog.message()); await dialog.accept(); });
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
  await expect(page.getByText(/Annotations not synced/)).toBeVisible();
  await page.getByRole('button', { name: 'Submit exam', exact: true }).click();
  await expect.poll(state.getSubmissionCount).toBe(1);
  expect(asked.at(-1)).toContain('Submit without those marks?');
});
