import { expect, Page, test } from '@playwright/test';

const attemptId = '90111111-1111-4111-8111-111111111111';
const testId = '90222222-2222-4222-8222-222222222222';
const q1 = '90333333-3333-4333-8333-333333333331';
const q2 = '90333333-3333-4333-8333-333333333332';
const q1Options = Array.from({ length: 5 }, (_, index) => `90444444-4444-4444-8444-44444444444${index + 1}`);
const q2Options = Array.from({ length: 5 }, (_, index) => `90555555-5555-4555-8555-55555555555${index + 1}`);
const q1Correct = q1Options[0];
const q2Correct = q2Options[0];
const student = { id: 'student-feedback', email: 'student@example.test', full_name: 'Tutor Student', role: 'STUDENT', status: 'ACTIVE', emailVerified: true };

function endpoint(url: string) {
  const pathname = new URL(url).pathname;
  const marker = '/api/v1';
  const index = pathname.indexOf(marker);
  return index >= 0 ? pathname.slice(index + marker.length) || '/' : pathname;
}

function optionRows(ids: string[], prefix: string) {
  return ids.map((id, index) => ({ id, optionText: `${prefix} option ${String.fromCharCode(65 + index)}`, displayOrder: index + 1 }));
}

function structuredFeedback(ids: string[], selected: string, correct: string, prefix: string) {
  return {
    is_correct: selected === correct,
    question_explanation: `${prefix} question takeaway.`,
    selected_option: { id: selected, explanation: `${prefix} selected rationale.` },
    correct_option: { id: correct, explanation: `${prefix} correct rationale.` },
    options: ids.map((id, index) => ({ id, explanation: `${prefix} rationale ${String.fromCharCode(65 + index)}.` })),
  };
}

async function mockTutor(page: Page) {
  const answers = new Map<string, string>();
  await page.addInitScript(() => {
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.setItem('mdp-theme', 'light');
    localStorage.setItem('mdp-locale', 'en');
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    const target = endpoint(request.url());
    const isData = request.resourceType() === 'fetch' || request.resourceType() === 'xhr';
    if (!isData || (!request.url().includes('/api/v1') && new URL(request.url()).port !== '3000')) return route.fallback();
    const headers = {
      'access-control-allow-origin': request.headers().origin || 'http://127.0.0.1:3001',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const respond = (body: unknown, status = 200) => route.fulfill({ status, headers, contentType: 'application/json', body: JSON.stringify(body) });

    if (target === '/auth/refresh') return respond({ access_token: 'tutor-feedback-token', user: student });
    if (target === '/auth/me') return respond(student);
    if (target === '/notifications/unread/count') return respond({ count: 0 });
    if (target.startsWith('/notifications?')) return respond({ data: [] });
    if (target === `/tests/attempts/${attemptId}/workspace-state`) return respond({
      attempt: { id: attemptId, testId, testMode: 'TUTOR', status: 'IN_PROGRESS', deadline: null, startedAt: new Date().toISOString(), test: { title: 'Tutor Feedback Proof', durationMinutes: null, testType: 'CUSTOM' } },
      answers: [...answers.entries()].map(([questionId, selectedOptionId]) => ({ questionId, selectedOptionId })),
      flagged_question_ids: [],
      hard_question_ids: [],
      notes: [],
    });
    if (target === `/tests/${testId}/questions`) return respond([
      { questionId: q1, displayOrder: 1, marks: '1.00', question: { id: q1, questionText: 'Question one asks for the correct diagnosis.', questionType: 'MCQ', options: optionRows(q1Options, 'Diagnosis') } },
      { questionId: q2, displayOrder: 2, marks: '1.00', question: { id: q2, questionText: 'Question two asks for the correct management.', questionType: 'MCQ', options: optionRows(q2Options, 'Management') } },
    ]);
    if (target === `/tests/attempts/${attemptId}/answers/${q1}` && request.method() === 'PUT') {
      const selected = String((request.postDataJSON() as { selected_option_id: string }).selected_option_id);
      answers.set(q1, selected);
      const correct = selected === q1Correct;
      return respond({
        questionId: q1,
        selectedOptionId: selected,
        isCorrect: correct,
        explanation: correct ? 'Correct-answer explanation is visible immediately.' : 'Your choice: Wrong-answer explanation.\nCorrect answer: Correct-answer explanation.',
        tutor_feedback: structuredFeedback(q1Options, selected, q1Correct, 'Diagnosis'),
      });
    }
    if (target === `/tests/attempts/${attemptId}/answers/${q2}` && request.method() === 'PUT') {
      const selected = String((request.postDataJSON() as { selected_option_id: string }).selected_option_id);
      answers.set(q2, selected);
      const correct = selected === q2Correct;
      return respond({
        questionId: q2,
        selectedOptionId: selected,
        isCorrect: correct,
        explanation: correct ? 'Correct-answer explanation is visible immediately.' : 'Wrong-answer explanation is visible immediately.',
        tutor_feedback: structuredFeedback(q2Options, selected, q2Correct, 'Management'),
      });
    }
    return respond({});
  });
}

test('Tutor mode reveals concise feedback and all five option explanations only after an answer is saved', async ({ page }) => {
  await mockTutor(page);
  await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);

  await expect(page.getByText('Review all 5 options')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(5);

  await page.getByRole('radio').nth(1).click();
  await expect(page.locator('.tutor-explanation')).toContainText('Incorrect');
  await expect(page.locator('.tutor-explanation')).toContainText('Your choice: Wrong-answer explanation.');
  await expect(page.locator('.tutor-explanation')).toContainText('Correct answer: Correct-answer explanation.');

  await page.getByText('Review all 5 options').click();
  await expect(page.locator('.tutor-option-review-row')).toHaveCount(5);
  await expect(page.locator('.tutor-option-review-row.is-selected')).toContainText('Your choice');
  await expect(page.locator('.tutor-option-review-row.is-correct')).toContainText('Correct answer');
  await expect(page.locator('.tutor-option-takeaway')).toContainText('Diagnosis question takeaway.');
  await expect(page.locator('.tutor-option-review-list')).toContainText('Diagnosis rationale E.');

  await page.getByRole('button', { name: /Next question/i }).click();
  await expect(page.getByRole('radio')).toHaveCount(5);
  await page.getByRole('radio').first().click();
  await expect(page.locator('.tutor-explanation')).toContainText('Correct');
  await expect(page.locator('.tutor-explanation')).toContainText('Correct-answer explanation is visible immediately.');
  await page.getByText('Review all 5 options').click();
  await expect(page.locator('.tutor-option-review-row')).toHaveCount(5);
  await expect(page.locator('.tutor-option-review-row.is-selected.is-correct')).toContainText('Your choice');
  await expect(page.locator('.tutor-option-review-row.is-selected.is-correct')).toContainText('Correct answer');
});

for (const theme of ['light', 'dark'] as const) {
  test(`normal question text, larger choices and optional confidence in ${theme}`, async ({ page }) => {
    await mockTutor(page);
    await page.addInitScript(value => localStorage.setItem('mdp-theme', value), theme);
    const writes:Record<string,unknown>[]=[];
    page.on('request', request => { if (request.method()==='PUT' && /\/answers\//.test(request.url())) writes.push(request.postDataJSON()); });
    await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}&source=rounds`);
    await expect(page.locator('.exam-annotation-surface > h1')).toHaveCSS('font-size','17px');
    await expect(page.locator('.exam-annotation-surface > h1')).toHaveCSS('font-weight','400');
    await expect(page.locator('.exam-option-highlight-text').first()).toHaveCSS('font-size','18px');
    await page.getByRole('radio').first().click();
    await expect(page.locator('.tutor-explanation')).toContainText('Correct');
    expect(writes[0]).toEqual({selected_option_id:q1Options[0]});
    const confidence=page.getByRole('region',{name:'Answer confidence'});
    await expect(confidence).toContainText('Confidence (optional)');
    await expect(confidence.getByRole('button',{name:'High',exact:true})).toHaveAttribute('aria-pressed','false');
    await page.getByRole('button',{name:/Next question/}).click();
    await expect(page.locator('.exam-question-stem-text')).toHaveText('Question two asks for the correct management.');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  });
}

test('optional confidence can be rated and cleared after the answer saves',async({page})=>{
 await mockTutor(page);const writes:Record<string,unknown>[]=[];page.on('request',r=>{if(r.method()==='PUT'&&/\/answers\//.test(r.url()))writes.push(r.postDataJSON());});
 await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}`);await page.getByRole('radio').first().click();
 const high=page.getByRole('button',{name:'High',exact:true});await high.click();await expect(high).toHaveAttribute('aria-pressed','true');
 expect(writes[1]).toEqual({selected_option_id:q1Options[0],confidence_level:'HIGH'});
 await page.getByRole('button',{name:'Clear',exact:true}).click();await expect(high).toHaveAttribute('aria-pressed','false');
 expect(writes[2]).toEqual({selected_option_id:q1Options[0],confidence_level:null});
});

test('failed answer save retains a retry and blocks leaving an unsaved answer',async({page})=>{
 await mockTutor(page);await page.route(`**/answers/${q1}`,route=>route.fulfill({status:409,json:{message:'Answer save failed'}}));
 await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}`);await page.getByRole('radio').first().click();
 await expect(page.locator('.exam-session-error')).toBeVisible();
 await expect(page.getByRole('button',{name:/Next question/})).toBeDisabled();
 await page.unroute(`**/answers/${q1}`);await page.getByRole('radio').first().click();await expect(page.getByRole('button',{name:/Next question/})).toBeEnabled();
});

test('Tutor practice can finish with every answer saved and every confidence left blank',async({page})=>{
 await mockTutor(page);let submits=0;
 await page.route(`**/attempts/${attemptId}/submit`,async route=>{submits++;await route.fulfill({json:{id:attemptId,status:'SUBMITTED'}});});
 await page.route(`**/attempts/${attemptId}/review`,route=>route.fulfill({json:{attempt:{id:attemptId,testId,testMode:'TUTOR',status:'SUBMITTED',test:{title:'Optional confidence completed'}},questions:[]}}));
 await page.goto(`/mock-exam/session?attempt=${attemptId}&test=${testId}`);
 await page.getByRole('radio').first().click();await page.getByRole('button',{name:/Next question/}).click();await page.getByRole('radio').first().click();
 await expect(page.locator('.tutor-explanation')).toBeVisible();
 page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'End practice',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Optional confidence completed'})).toBeVisible();expect(submits).toBe(1);
});
