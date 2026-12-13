import { expect, Page, test } from '@playwright/test';

function endpoint(url: string) {
  const path = new URL(url).pathname;
  const marker = '/api/v1';
  const index = path.indexOf(marker);
  return index >= 0 ? path.slice(index + marker.length) || '/' : path;
}

async function authenticatedInstructor(page: Page) {
  const user = {
    id: '11111111-1111-4111-8111-111111111111',
    email: 'instructor@example.test',
    full_name: 'Dr Test Instructor',
    role: 'INSTRUCTOR',
    status: 'ACTIVE',
    emailVerified: true,
  };
  await page.addInitScript(() => {
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_logged_out_at');
    localStorage.setItem('mdp-theme', 'dark');
    localStorage.setItem('mdp-locale', 'en');
  });
  return user;
}

async function routeApi(
  page: Page,
  handler: (
    path: string,
    method: string,
  ) => Promise<{ status?: number; body?: unknown } | null> | { status?: number; body?: unknown } | null,
) {
  await page.route('**/*', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const isApi = url.pathname.includes('/api/v1') || url.port === '3000';
    if (!isApi) return route.fallback();
    const headers = {
      'access-control-allow-origin': request.headers().origin || 'http://127.0.0.1:3001',
      'access-control-allow-credentials': 'true',
      'access-control-allow-headers': 'authorization,content-type',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
      'cache-control': 'no-store',
    };
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
    const result = await handler(endpoint(request.url()), request.method());
    return route.fulfill({
      status: result?.status ?? 200,
      headers,
      contentType: 'application/json',
      body: JSON.stringify(result?.body ?? {}),
    });
  });
}

const course = {
  id: '20000000-0000-4000-8000-000000000001',
  courseCode: 'CVS-301',
  courseName: 'Cardiovascular Medicine',
  weeks: [{
    id: '40000000-0000-4000-8000-000000000001',
    weekNumber: 1,
    title: 'Cardiovascular Foundations',
    lectures: [{
      id: '50000000-0000-4000-8000-000000000001',
      lectureNumber: 1,
      title: 'Cardiac anatomy and circulation',
      topics: [{ id: '60000000-0000-4000-8000-000000000001', topicName: 'Cardiac anatomy and circulation' }],
    }],
  }],
};

function inspectionBody() {
  return {
    original_filename: 'cardiac-questions.pdf',
    file_sha256: 'a'.repeat(64),
    file_size: 2048,
    page_count: 2,
    extraction_method: 'TEXT_LAYER',
    extraction_confidence: 0.96,
    status: 'REVIEW_REQUIRED',
    inspector_contract_version: 7,
    enrichment_contract: 'QUESTION_AND_OPTION_EXPLANATIONS_V1',
    previously_published_from_same_file: 0,
    topic: { id: '60000000-0000-4000-8000-000000000001', name: 'Cardiac anatomy and circulation' },
    summary: { extracted: 1, valid: 1, needs_review: 0, invalid: 0, duplicates: 0 },
    issues: [],
    candidates: [{
      candidate_id: 'candidate-1',
      question_number: 1,
      source_page: 1,
      question_text: 'Which chamber receives oxygenated blood directly from the pulmonary veins?',
      options: [
        { label: 'A', option_text: 'Right atrium', is_correct: false, explanation: 'The right atrium receives systemic venous blood.' },
        { label: 'B', option_text: 'Left atrium', is_correct: true, explanation: 'Pulmonary veins drain oxygenated blood into the left atrium.' },
        { label: 'C', option_text: 'Right ventricle', is_correct: false, explanation: 'The right ventricle receives blood from the right atrium.' },
        { label: 'D', option_text: 'Left ventricle', is_correct: false, explanation: 'The left ventricle receives blood from the left atrium.' },
        { label: 'E', option_text: 'Aorta', is_correct: false, explanation: 'The aorta carries blood away from the left ventricle.' },
      ],
      explanation: 'Pulmonary veins return oxygenated blood to the left atrium.',
      difficulty: 'MEDIUM',
      marks: 1,
      extraction_confidence: 0.96,
      topic_confidence: 0.42,
      status: 'VALID',
      issues: [],
      duplicate: null,
      ai_enrichment: { status: 'GENERATED', model: 'Muse Spark 1.3', confidence: 0.93 },
    }],
  };
}

async function openInspection(page: Page, inspection = inspectionBody(), upload: 'pdf' | 'json' | 'txt' | 'library' = 'pdf') {
  const user = await authenticatedInstructor(page);
  await routeApi(page, async (path, method) => {
    if(path==='/sheet-library')return {body:[{id:'sheet-1',courseId:course.id,name:'heart.pdf',kind:'MCQ',size:1234,created:'2026-12-11'}]};
    if(path==='/sheet-library/sheet-1/file')return {body:'%PDF-1.4'};
    if(path==='/sheet-library/sheet-1/text')return {body:{text:'Heart questions',pages:2,empty:0}};
    if (path === '/auth/refresh') return { body: { access_token: 'question-import-test-access', user } };
    if (path === '/auth/me') return { body: user };
    if (path === '/notifications/unread/count') return { body: { count: 0 } };
    if (path === '/notifications') return { body: { data: [] } };
    if (path === '/academic/semesters') return { body: [] };
    if (path === '/academic/courses') return { body: { data: [{ id: course.id, courseCode: course.courseCode, courseName: course.courseName }] } };
    if (path === `/academic/courses/${course.id}`) return { body: course };
    if (path === '/questions/imports/inspect' && method === 'POST') return { body: inspection };
    return null;
  });

  await page.goto('/instructor/questions/import'+(upload==='library'?'?library=1':''));
  await expect(page.getByRole('heading', { name: 'Import questions' })).toBeVisible();
  if(upload==='library'){
    await page.getByRole('button',{name:'Extract text'}).click();
    await expect(page.getByLabel('Extracted text')).toHaveValue('Heart questions');
    await page.getByRole('button',{name:'Use for MCQ review'}).click();
    await expect(page.locator('.sheet-library fieldset')).toHaveCount(0);
    await expect(page.locator('.question-import-fields').getByLabel('Course')).toHaveValue(course.id);
  } else await page.getByLabel('Course').selectOption(course.id);
  await page.getByLabel('Destination topic').selectOption('60000000-0000-4000-8000-000000000001');
  if(upload!=='library')await page.locator('input[type="file"]').setInputFiles({
    name: `cardiac-questions.${upload}`,
    mimeType: upload === 'txt' ? 'text/plain' : upload === 'json' ? 'application/json' : 'application/pdf',
    buffer: upload !== 'pdf' ? Buffer.from(JSON.stringify({ questions: [{
      question_text: 'Which chamber receives blood from the pulmonary veins?',
      options: ['A', 'B', 'C', 'D', 'E'].map((label) => ({ label, option_text: `Option ${label}`, is_correct: label === 'B' })),
    }] })) : Buffer.from('%PDF-1.4\n1 0 obj << /Type /Page >> endobj\n%%EOF'),
  });
  await page.getByText(/I confirm I have permission/i).click();
  await page.getByRole('button', { name: /Inspect file/i }).click();
  await expect(page.getByText('Question 1').first()).toBeVisible();
}

test('instructor uploads JSON and reviews the candidate in the same inspector', async ({ page }) => {
  await openInspection(page, { ...inspectionBody(), original_filename: 'cardiac-questions.json', extraction_method: 'JSON', page_count: 0 }, 'json');
  await expect(page.getByText('cardiac-questions.json')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Choice B' }).first()).toHaveValue('Left atrium');
});

test('instructor uploads a text file containing JSON', async ({ page }) => {
  await openInspection(page, { ...inspectionBody(), original_filename: 'cardiac-questions.txt', extraction_method: 'JSON', page_count: 0 }, 'txt');
  await expect(page.getByText('cardiac-questions.txt')).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Choice B' }).first()).toHaveValue('Left atrium');
});

test('instructor inspects a five-option PDF candidate and publishes an approved question', async ({ page }) => {
  let publishBody: Record<string, unknown> | null = null;
  await openInspection(page);

  await page.route('**/api/v1/questions/imports/publish', async route => {
    publishBody = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 201,
      headers: {
        'access-control-allow-origin': route.request().headers().origin || 'http://127.0.0.1:3001',
        'access-control-allow-credentials': 'true',
      },
      contentType: 'application/json',
      body: JSON.stringify({ created: 1, reused: 0, skipped: 0 }),
    });
  });

  if(await page.getByText('96%').first().isVisible())await expect(page.getByText('96%').first()).toBeVisible();else{await page.getByRole('button',{name:'Source details'}).click();await expect(page.getByText(/Extraction 96%/)).toBeVisible();await page.getByRole('button',{name:'Return to review'}).click();}
  await expect(page.locator('input[value="Left atrium"]')).toBeVisible();
  await expect(page.locator('input[value="Aorta"]')).toBeVisible();
  await page.getByRole('button',{name:'Explanations',exact:true}).click();
  await expect(page.getByText(/A\) Incorrect:/i)).toBeVisible();
  await expect(page.getByText(/B\) Correct:/i)).toBeVisible();
  const explanationEditors = page.locator('.question-import-option-explanation');
  await expect(explanationEditors).toHaveCount(5);
  const explanationGeometry = await explanationEditors.evaluateAll((editors) => editors.map((editor) => {
    const textarea = editor.querySelector('textarea');
    const optionBlock = editor.closest('.question-import-option-block');
    const optionRow = optionBlock?.querySelector('.question-import-option-row');
    const candidate = editor.closest('.question-import-candidate');
    return {
      editorWidth: editor.clientWidth,
      textareaWidth: textarea?.clientWidth ?? 0,
      blockWidth: optionBlock instanceof HTMLElement ? optionBlock.clientWidth : 0,
      rowClientWidth: optionRow instanceof HTMLElement ? optionRow.clientWidth : 0,
      rowScrollWidth: optionRow instanceof HTMLElement ? optionRow.scrollWidth : 0,
      candidateClientWidth: candidate instanceof HTMLElement ? candidate.clientWidth : 0,
      candidateScrollWidth: candidate instanceof HTMLElement ? candidate.scrollWidth : 0,
    };
  }));

  for (const geometry of explanationGeometry) {
    expect(geometry.editorWidth).toBeGreaterThan(0);
    expect(geometry.textareaWidth / geometry.editorWidth).toBeGreaterThanOrEqual(0.98);
    expect(geometry.editorWidth / geometry.blockWidth).toBeGreaterThanOrEqual(0.98);
    expect(geometry.rowScrollWidth).toBeLessThanOrEqual(geometry.rowClientWidth + 1);
    expect(geometry.candidateScrollWidth).toBeLessThanOrEqual(geometry.candidateClientWidth + 1);
  }

  await expect(page.locator('.question-import-review-heading')).toContainText('0');

  await page.getByRole('button', { name: /Approve all ready/i }).first().click();
  await expect(page.locator('.question-import-review-heading')).toContainText('1');
  await page.getByRole('button', { name: /Publish approved/i }).click();
  await expect(page.getByRole('heading', {name:'Check before publishing'})).toBeVisible();
  await page.getByRole('button', {name:/Confirm publication/}).click();

  await expect.poll(() => publishBody).not.toBeNull();
  const body = publishBody as { topic_id?: string; candidates?: Array<{ approved?: boolean; options?: Array<{ is_correct?: boolean }> }> };
  expect(body.topic_id).toBe('60000000-0000-4000-8000-000000000001');
  expect(body.candidates?.[0]?.approved).toBe(true);
  expect(body.candidates?.[0]?.options).toHaveLength(5);
  expect(body.candidates?.[0]?.options?.filter(option => option.is_correct)).toHaveLength(1);
});

test('publishes only the focused MCQ even when other questions are approved', async ({ page }) => {
  const first = inspectionBody().candidates[0];
  const inspection = {
    ...inspectionBody(),
    summary: { extracted: 2, valid: 2, needs_review: 0, invalid: 0, duplicates: 0 },
    candidates: [
      { ...first, candidate_id: 'candidate-1', question_number: 1, source_section: 'Lecture One: Cardiac anatomy' },
      { ...first, candidate_id: 'candidate-2', question_number: 2, source_section: 'Lecture Two: Pharmacology', question_text: 'Which chamber receives blood from the lungs through pulmonary veins?' },
    ],
  };
  await openInspection(page, inspection);
  let payload: { candidates: Array<{ question_text: string; approved: boolean }> } | null = null;
  await page.route('**/api/v1/questions/imports/publish', async route => {
    payload = route.request().postDataJSON() as typeof payload;
    await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({created:1,reused:0,skipped:0})});
  });
  await page.getByRole('button', { name: /Approve all ready/i }).first().click();
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.question-import-focused-direct-actions > summary').click();
  await page.getByRole('button', { name: 'Publish this question only' }).click();
  await expect(page.getByRole('heading', {name:'Check before publishing'})).toBeVisible();
  await page.getByRole('button', {name:/Confirm publication/}).click();
  await expect.poll(() => payload).not.toBeNull();
  expect(payload!.candidates).toHaveLength(1);
  expect(payload!.candidates[0].question_text).toBe(first.question_text);
  expect(payload!.candidates[0].approved).toBe(true);
});

test('publishes only the current lecture from a mixed PDF', async ({ page }) => {
  const first = inspectionBody().candidates[0];
  const inspection = {
    ...inspectionBody(),
    summary: { extracted: 3, valid: 3, needs_review: 0, invalid: 0, duplicates: 0 },
    candidates: [
      { ...first, candidate_id: 'first', question_number: 1, source_section: 'Lecture One: Anatomy' },
      { ...first, candidate_id: 'second', question_number: 2, source_section: 'Lecture One: Anatomy', question_text: 'Which chamber is adjacent to the pulmonary venous circulation?' },
      { ...first, candidate_id: 'third', question_number: 1, source_section: 'Lecture Two: Physiology', question_text: 'What is the main cardiac conduction pacemaker located in the atrium?' },
    ],
  };
  await openInspection(page, inspection);
  let payload: { candidates: Array<{ question_text: string; source_section: string }> } | null = null;
  await page.route('**/api/v1/questions/imports/publish', async route => {
    payload = route.request().postDataJSON() as typeof payload;
    await route.fulfill({status:201,contentType:'application/json',body:JSON.stringify({created:2,reused:0,skipped:0})});
  });
  page.once('dialog', dialog => dialog.accept());
  await page.locator('.question-import-focused-direct-actions > summary').click();
  await page.getByRole('button', { name: 'Publish ready questions in this lecture only' }).click();
  await expect(page.getByRole('heading', {name:'Check before publishing'})).toBeVisible();
  await page.getByRole('button', {name:/Confirm publication/}).click();
  await expect.poll(() => payload).not.toBeNull();
  expect(payload!.candidates).toHaveLength(2);
  expect(payload!.candidates.every(item => item.source_section === 'Lecture One: Anatomy')).toBe(true);
});

test('removing a populated fifth choice is atomic and exposes four-choice review', async ({ page }) => {
  await openInspection(page);

  await expect(page.locator('.question-import-option-row')).toHaveCount(5);
  await expect(page.getByRole('textbox', { name: 'Choice E', exact: true })).toHaveValue('Aorta');
  await expect(page.getByRole('button', { name: 'Remove choice E', exact: true })).toHaveCount(1);

  await page.getByRole('button', { name: 'Remove choice E', exact: true }).click();

  await expect(page.getByRole('alertdialog', { name: 'Confirm destructive action' })).toHaveCount(0);
  await expect(page.locator('.question-import-option-row')).toHaveCount(4);
  await expect(page.getByText(/currently 4/)).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Choice E', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Remove choice E' })).toHaveCount(0);
  await expect(page.getByText(/intentionally has four answer choices/i)).toBeVisible();

  const labels = await page.locator('.question-import-option-row strong').allTextContents();
  expect(labels).toEqual(['A', 'B', 'C', 'D']);
});

test('inspector lets an instructor repair missing or extra answer choices before publication', async ({ page }) => {
  const source = inspectionBody();
  source.candidates[0].options = source.candidates[0].options.slice(0, 2);
  source.candidates[0].status = 'INVALID';
  source.summary = { extracted: 1, valid: 0, needs_review: 0, invalid: 1, duplicates: 0 };

  await openInspection(page, source);

  await expect(page.locator('.question-import-option-row')).toHaveCount(2);
  await expect(page.getByText(/currently 2/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add choice' })).toBeEnabled();

  await page.getByRole('button', { name: 'Add choice' }).click();
  await page.getByRole('button', { name: 'Add choice' }).click();
  await page.getByRole('button', { name: 'Add choice' }).click();

  await expect(page.locator('.question-import-option-row')).toHaveCount(5);
  await expect(page.getByRole('button', { name: 'Add choice' })).toBeDisabled();

  await page.getByRole('button', { name: 'Remove choice E', exact: true }).click();
  await expect(page.getByRole('alertdialog', { name: 'Confirm destructive action' })).toHaveCount(0);
  await expect(page.locator('.question-import-option-row')).toHaveCount(4);
  await expect(page.getByText(/currently 4/)).toBeVisible();
  await expect(page.getByText(/intentionally has four answer choices/i)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add choice' })).toBeEnabled();
});

test('bulk confirmation approves the intent of every four-choice MCQ at once', async ({ page }) => {
  const source = inspectionBody();
  const template = source.candidates[0];
  source.candidates = Array.from({ length: 3 }, (_, index) => ({
    ...template,
    candidate_id: `candidate-four-${index + 1}`,
    question_number: index + 1,
    question_text: `Four-choice cardiac question ${index + 1} with sufficient stem text?`,
    options: template.options.slice(0, 4).map((option) => ({ ...option })),
    status: 'NEEDS_REVIEW' as const,
    issues: [{
      code: 'FOUR_OPTION_MCQ',
      severity: 'WARNING' as const,
      message: 'This MCQ contains four answer choices (A-D).',
    }],
    ai_enrichment: { ...template.ai_enrichment },
  }));
  source.summary = { extracted: 3, valid: 0, needs_review: 3, invalid: 0, duplicates: 0 };

  let publishBody: {
    candidates?: Array<{
      approved?: boolean;
      allow_four_options?: boolean;
      options?: Array<{ is_correct?: boolean }>;
    }>;
  } | null = null;

  await openInspection(page, source);
  await page.route('**/api/v1/questions/imports/publish', async route => {
    publishBody = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      headers: {
        'access-control-allow-origin': route.request().headers().origin || 'http://127.0.0.1:3001',
        'access-control-allow-credentials': 'true',
      },
      contentType: 'application/json',
      body: JSON.stringify({ created: 3, reused: 0, skipped: 0 }),
    });
  });

  const visibleConfirmations = page.locator('.question-import-confirm').filter({
    hasText: 'intentionally has four answer choices',
  }).locator('input[type="checkbox"]');
  await expect(visibleConfirmations.first()).not.toBeChecked();

  const confirmAll = page.getByRole('button', { name: /Confirm all 4-choice MCQs \(3\)/i });
  await expect(confirmAll).toBeEnabled();
  await confirmAll.click();

  // Desktop renders every editor; mobile intentionally mounts only the active
  // editor. The publication payload below proves that all three candidates,
  // including the unmounted mobile candidates, were confirmed in state.
  await expect(visibleConfirmations.first()).toBeChecked();
  await expect(page.getByRole('button', { name: /All 4-choice MCQs confirmed \(3\)/i })).toBeDisabled();

  await page.getByRole('button', { name: /Approve all ready/i }).first().click();
  await page.getByRole('button', { name: /Publish approved \(3\)/i }).click();
  await expect(page.getByRole('heading', {name:'Check before publishing'})).toBeVisible();
  await page.getByRole('button', {name:/Confirm publication/}).click();

  await expect.poll(() => publishBody).not.toBeNull();
  expect(publishBody?.candidates).toHaveLength(3);
  expect(publishBody?.candidates?.every((candidate) =>
    candidate.approved
    && candidate.allow_four_options
    && candidate.options?.length === 4
    && candidate.options.filter((option) => option.is_correct).length === 1
  )).toBe(true);
});

test('incomplete structural extraction is visible and blocks bulk approval', async ({ page }) => {
  const source = inspectionBody();
  source.extraction_method = 'HYBRID_OCR';
  Object.assign(source.summary, {
    expected: 3,
    missing: 2,
    structurally_complete: false,
  });
  Object.assign(source, {
    extraction_breakdown: { text_layer_pages: 1, ocr_pages: 1, empty_pages: 0 },
    pages: [{
      page: 1,
      source: 'OCR',
      confidence: 0.88,
      text_length: 420,
      ocr_attempted: true,
      layout_reflowed: true,
    }],
    sections: [{
      title: 'Cardiac anatomy',
      questions: 1,
      expected_questions: 3,
      missing_question_numbers: [2, 3],
      unexpected_question_numbers: [],
      duplicate_question_numbers: [],
      answer_key_conflicts: [],
      completeness: 1 / 3,
    }],
    issues: [{
      code: 'SECTION_QUESTIONS_MISSING',
      severity: 'ERROR',
      message: 'Cardiac anatomy: answer key expects 3 question(s), but 1 was parsed.',
    }],
  });

  await openInspection(page, source);

  await expect(page.getByText('HYBRID OCR')).toBeVisible();
  await expect(page.getByText('1 / 3').first()).toBeVisible();
  await expect(page.getByText(/Missing: 2, 3/)).toBeVisible();
  await expect(page.getByText(/Page 1 · OCR · 88%/)).toBeVisible();
  await expect(page.getByRole('button', { name: /Approve all ready/i }).first()).toBeDisabled();
  await expect(page.getByRole('button', { name: /Generate missing explanations/i })).toBeDisabled();
  await page.getByRole('button',{name:'Explanations',exact:true}).click();
  await expect(page.getByRole('button', { name: /Regenerate explanation/i })).toBeDisabled();
});

test('manual explanation UI enforces 700 characters and blocks more than three sentences', async ({ page }) => {
  await openInspection(page);

  await page.getByRole('button',{name:'Explanations',exact:true}).click();
  const takeaway = page.getByLabel(/Question-level takeaway/i);
  await expect(takeaway).toHaveAttribute('maxlength', '700');
  await expect(page.getByText(/\/700$/).last()).toBeVisible();

  await takeaway.fill('First sentence. Second sentence. Third sentence. Fourth sentence.');

  await expect(page.getByText('Question explanation must be at most 3 sentences and 700 characters.')).toBeVisible();
  await expect(page.locator('.question-import-candidate .role-status').filter({ hasText: /^INVALID$/ }).first()).toBeVisible();
  await expect(page.getByLabel('Approve for publication')).toBeDisabled();
});


test('AI generation explains a stale backend 404 instead of showing a generic 404', async ({ page }) => {
  await openInspection(page);

  await page.route('**/api/v1/questions/imports/enrich', async route => {
    await route.fulfill({
      status: 404,
      contentType: 'application/json',
      body: JSON.stringify({
        statusCode: 404,
        message: 'Cannot POST /api/v1/questions/imports/enrich',
        error: 'Not Found',
      }),
    });
  });

  await page.getByRole('button',{name:'Explanations',exact:true}).click();
  await page.getByRole('button', { name: 'Regenerate explanation' }).click();

  await expect(page.getByText(/frontend and backend are on different builds/i).first()).toBeVisible();
  await expect(page.getByText(/deploy\/restart the backend from the same branch/i).first()).toBeVisible();
});

test('AI candidate failures are reported as failures instead of a false success', async ({ page }) => {
  await openInspection(page);

  await page.route('**/api/v1/questions/imports/enrich', async route => {
    const failed = inspectionBody().candidates[0];
    await route.fulfill({
      status: 200,
      headers: {
        'access-control-allow-origin': route.request().headers().origin || 'http://127.0.0.1:3001',
        'access-control-allow-credentials': 'true',
      },
      contentType: 'application/json',
      body: JSON.stringify({
        enrichment_contract: 'QUESTION_AND_OPTION_EXPLANATIONS_V1',
        issues: [{ code: 'AI_ENRICHMENT_PARTIAL', severity: 'WARNING', message: '0 generated · 1 failed.' }],
        candidates: [{
          ...failed,
          explanation: null,
          options: failed.options.map(option => ({ ...option, explanation: null })),
          ai_enrichment: { ...failed.ai_enrichment, status: 'FAILED' },
          issues: [{
            code: 'AI_ENRICHMENT_FAILED',
            severity: 'WARNING',
            message: 'OpenRouter request failed (401).',
          }],
        }],
      }),
    });
  });

  await page.getByRole('button',{name:'Explanations',exact:true}).click();
  await page.getByRole('button', { name: 'Regenerate explanation' }).click();

  await expect(page.getByText('Explanation generation failed')).toBeVisible();
  await expect(page.getByText(/0 generated · 1 question\(s\) failed/)).toBeVisible();
  await expect(page.getByText('Explanations ready for review')).toHaveCount(0);
});

test('billing exhaustion stops later enrichment batches and reports deferred questions', async ({ page }) => {
  const source = inspectionBody();
  const template = source.candidates[0];
  source.candidates = Array.from({ length: 12 }, (_, index) => ({
    ...template,
    candidate_id: `candidate-${index + 1}`,
    question_number: index + 1,
    question_text: `Which chamber receives oxygenated blood in scenario ${index + 1}?`,
    explanation: null,
    options: template.options.map((option) => ({ ...option, explanation: null })),
    ai_enrichment: null,
  }));
  source.summary = { extracted: 12, valid: 12, needs_review: 0, invalid: 0, duplicates: 0 };
  await openInspection(page, source);

  let enrichCalls = 0;
  await page.route('**/api/v1/questions/imports/enrich', async route => {
    enrichCalls += 1;
    const request = route.request().postDataJSON() as { candidates: typeof source.candidates };
    const candidates = request.candidates.map((candidate, index) => index === 0 ? {
      ...candidate,
      explanation: 'Pulmonary veins return oxygenated blood to the left atrium.',
      options: candidate.options.map((option) => ({ ...option, explanation: `${option.label} rationale.` })),
      status: 'VALID',
      issues: [],
      ai_enrichment: { status: 'GENERATED', model: 'meta/muse-spark-1.3' },
    } : {
      ...candidate,
      status: 'NEEDS_REVIEW',
      issues: [{
        code: 'AI_ENRICHMENT_DEFERRED_BILLING',
        severity: 'WARNING',
        message: 'OpenRouter has insufficient usable credit; add credits before retrying.',
      }],
      ai_enrichment: { status: 'DEFERRED_BILLING' },
    });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        enrichment_contract: 'QUESTION_AND_OPTION_EXPLANATIONS_V1',
        candidates,
        issues: [{ code: 'AI_ENRICHMENT_BILLING_DEFERRED', severity: 'WARNING', message: '1 generated · 9 deferred.' }],
        enrichment_summary: { generated: 1, cached: 0, failed: 0, billing_deferred: 9 },
      }),
    });
  });

  await page.getByRole('button', { name: /Generate missing explanations/i }).click();

  await expect.poll(() => enrichCalls).toBe(1);
  await expect(page.getByText(/1 generated · 0 reused · 11 deferred/)).toBeVisible();

  // Both responsive layouts render exactly one focused editor. Select the
  // second candidate, which the mocked provider marked DEFERRED_BILLING.
  const mobileNavigator = page.locator('.question-import-mobile-list');
  if (await mobileNavigator.count()) {
    await page.locator('.import-mobile-queue > summary').click();
    await mobileNavigator.locator('button').nth(1).click();
  } else {
    await page.getByRole('button', { name: 'Open question 2' }).click();
  }
  await expect(page.getByText('AI DEFERRED BILLING').first()).toBeVisible();
});


test('mobile review mounts only one full MCQ editor for a large inspected PDF', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });

  const source = inspectionBody();
  const template = source.candidates[0];
  source.candidates = Array.from({ length: 80 }, (_, index) => ({
    ...template,
    candidate_id: `candidate-mobile-${index + 1}`,
    question_number: index + 1,
    question_text: `Which chamber receives oxygenated blood in mobile scenario ${index + 1}?`,
    options: template.options.map((option) => ({ ...option })),
  }));
  source.summary = { extracted: 80, valid: 80, needs_review: 0, invalid: 0, duplicates: 0 };

  await openInspection(page, source);

  await expect(page.locator('.question-import-mobile-list > button')).toHaveCount(80);
  await expect(page.locator('.question-import-candidate')).toHaveCount(1);
  await expect(page.locator('.question-import-option-row')).toHaveCount(5);
  await expect(page.locator('.question-import-candidate')).toContainText('Question 1');

  await page.locator('.import-mobile-queue > summary').click();
  await page.locator('.question-import-mobile-list > button').nth(39).click();

  await expect(page.locator('.question-import-candidate')).toHaveCount(1);
  await expect(page.locator('.question-import-candidate')).toContainText('Question 40');
  await expect(page.locator('.question-import-option-row')).toHaveCount(5);
  await expect(page.locator('.question-import-mobile-nav')).toContainText('40 / 80');
});

test('publication has a destination preview, preserves edits on failure, and only publishes on final confirmation',async({page})=>{
 await openInspection(page);let calls=0;
 await page.route('**/questions/imports/publish',async route=>{calls++;await route.fulfill({status:calls===1?409:201,json:calls===1?{message:'Publication is temporarily blocked'}:{created:1,reused:0,skipped:0}});});
 await page.getByLabel('Marks',{exact:true}).fill('2');
 await page.getByRole('button',{name:'Approve all ready',exact:true}).click();await page.getByRole('button',{name:/Publish approved/}).click();
 await expect(page.getByRole('heading',{name:'Check before publishing'})).toBeVisible();expect(calls).toBe(0);
 await expect(page.getByRole('dialog',{name:'Publication review'})).toContainText('Cardiac anatomy and circulation');
 if(test.info().project.name==='chromium-desktop')await page.screenshot({path:test.info().outputPath('import-publish-dark.png'),fullPage:true});
 await page.getByRole('button',{name:/Confirm publication/}).click();await expect(page.getByRole('dialog',{name:'Publication review'}).locator('.form-error')).toHaveText('Publication is temporarily blocked');
 await page.getByRole('button',{name:'Back to review'}).click();await expect(page.getByLabel('Marks',{exact:true})).toHaveValue('2');
 await page.getByRole('button',{name:/Publish approved/}).click();await page.getByRole('button',{name:/Confirm publication/}).click();
 await expect(page.getByRole('heading',{name:'Question bank updated'})).toBeVisible();expect(calls).toBe(2);
});

test('source details preserve the draft and cancelling a new import keeps the current batch',async({page})=>{
 await openInspection(page);await page.getByLabel('Question stem').fill('Keep this unpublished edit.');await page.getByRole('button',{name:'Source details'}).click();
 await expect(page.getByRole('heading',{name:'Current import'})).toBeVisible();
 page.once('dialog',dialog=>dialog.dismiss());await page.getByRole('button',{name:'Start new import',exact:true}).click();
 await page.getByRole('button',{name:'Return to review'}).click();await expect(page.getByLabel('Question stem')).toHaveValue('Keep this unpublished edit.');
});

test('workbench shows the editor without a wizard, keeps explanations optional, and fits both themes',async({page})=>{
 await openInspection(page);
 while(await page.getByRole('button',{name:'Dismiss message',exact:true}).count())await page.getByRole('button',{name:'Dismiss message',exact:true}).first().click();
 await expect(page.locator('.import-steps')).toHaveCount(0);await expect(page.locator('.question-import-upload-form')).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Question & answers'})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByLabel(/Question-level takeaway/)).not.toBeVisible();
 const checkbox=page.locator('.question-import-approve input');await expect(checkbox).toHaveCSS('width','20px');await expect(checkbox).toHaveCSS('height','20px');
 await expect(page.getByRole('heading',{name:'Import questions'})).toHaveCSS('font-size','28px');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 for(const part of ['.import-file-identity strong','.import-file-identity > button']){const box=await page.locator(part).boundingBox();expect(box!.x).toBeGreaterThanOrEqual(0);expect(box!.x+box!.width).toBeLessThanOrEqual((page.viewportSize()?.width||1280)+1);}
 if(test.info().project.name==='chromium-desktop'){const rect=await page.locator('.question-import-candidate').boundingBox();expect(rect!.y).toBeLessThan(740);}
 if(['chromium-desktop','chromium-mobile-small'].includes(test.info().project.name))await page.screenshot({path:test.info().outputPath('import-review-dark.png'),fullPage:true});
 const headerTheme=page.locator('.pp-profile > .global-theme-toggle');if(await headerTheme.isVisible())await headerTheme.click();else{await page.locator('.profile-menu-trigger').click();await page.locator('.profile-theme-row').getByRole('button',{name:'Switch to light theme'}).click();await page.locator('.profile-menu-trigger').click();}
 await expect(page.locator('html')).toHaveAttribute('data-theme','light');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 if(['chromium-desktop','chromium-mobile-small'].includes(test.info().project.name))await page.screenshot({path:test.info().outputPath('import-review-light.png'),fullPage:true});
 await page.getByRole('button',{name:'Source details'}).click();page.once('dialog',dialog=>dialog.accept());await page.getByRole('button',{name:'Start new import',exact:true}).click();await expect(page.getByRole('heading',{name:'Choose a file and its destination'})).toBeVisible();
 if(['chromium-desktop','chromium-mobile-small'].includes(test.info().project.name))await page.screenshot({path:test.info().outputPath('import-upload-light.png'),fullPage:true});
});

test('instructor navigation groups teaching tools and preserves the selected course',async({page})=>{
 await openInspection(page);const nav=page.getByRole('navigation',{name:'Primary navigation'});const menu=page.getByRole('button',{name:'Open menu',exact:true});if(await menu.isVisible())await menu.click();
 if(!await menu.isVisible()){const boxes=await nav.locator(':scope > a, :scope > details').evaluateAll(items=>items.map(item=>{const r=item.getBoundingClientRect();return {x:r.x,right:r.right,width:r.width};}));expect(boxes).toHaveLength(5);for(let i=1;i<boxes.length;i++)expect(boxes[i].x).toBeGreaterThanOrEqual(boxes[i-1].right-1);}
 await expect(nav.getByRole('link',{name:'Teaching content',exact:true})).toHaveAttribute('aria-current','page');
 const closeMenu=page.getByRole('button',{name:'Close menu',exact:true});if(await closeMenu.isVisible())await closeMenu.click();
 const types=page.getByRole('navigation',{name:'Teaching content types'});
 for(const name of ['Question bank','Essay cases','Flashcards','Resources'])await expect(types.getByRole('link',{name,exact:true})).toBeVisible();
 await expect(types.getByRole('link',{name:'Question bank',exact:true})).toHaveAttribute('aria-current','page');
 await page.locator('.journey-context-switcher > summary').click();
 await expect(page.getByRole('combobox',{name:'Week scope',exact:true})).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.locator('.journey-context-switcher')).not.toHaveAttribute('open','');
});


test('approve and next advances only reviewed publishable questions and removal can be undone',async({page})=>{
 const body=inspectionBody();body.candidates=[body.candidates[0],{...body.candidates[0],candidate_id:'candidate-second',question_number:2,question_text:'A second question to review.'}];
 await openInspection(page,body);await page.getByRole('button',{name:'Approve & next',exact:true}).click();
 await expect(page.locator('.question-import-candidate')).toContainText('Question 2');await expect(page.locator('.import-approved-count')).toContainText('1 / 2');
 await page.locator('.question-import-remove-btn').click();await expect(page.locator('.import-undo')).toContainText('Question 2');
 await page.getByRole('button',{name:'Undo removal'}).click();await expect(page.locator('.import-approved-count')).toContainText('1 / 2');
});

test('publication dialog traps focus, cancels with Escape, and restores the invoking action',async({page})=>{
 await openInspection(page);await page.getByRole('button',{name:'Approve all ready',exact:true}).click();const trigger=page.getByRole('button',{name:/Publish approved/});await trigger.click();
 const dialog=page.getByRole('dialog',{name:'Publication review'});await expect(dialog).toBeVisible();
 for(let i=0;i<5;i++){await page.keyboard.press('Tab');expect(await dialog.evaluate(element=>element.contains(document.activeElement))).toBe(true);}
 await page.keyboard.press('Escape');await expect(dialog).toHaveCount(0);await expect(trigger).toBeFocused();await expect(page.getByLabel('Approve for publication')).toBeChecked();
});


test('editing generated source exposes the explanation recovery action before approval',async({page})=>{
 await openInspection(page);await page.getByLabel('Question stem').fill('An updated question stem.');
 await expect(page.getByLabel('Approve for publication')).toBeDisabled();await expect(page.getByRole('button',{name:'Approve & next',exact:true})).toBeDisabled();
 await page.getByRole('button',{name:'Review explanations',exact:true}).click();await expect(page.getByRole('button',{name:'Explanations',exact:true})).toHaveAttribute('aria-pressed','true');
 await expect(page.getByRole('button',{name:'Regenerate explanation',exact:true})).toBeVisible();
});

test('a saved PDF can be inspected without a second local upload and exported before publishing',async({page})=>{
  await openInspection(page,inspectionBody(),'library');
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download question JSON'}).click()]);
  const data=JSON.parse(await (await import('node:fs/promises')).readFile(await download.path(),'utf8'));
  expect(data.questions[0].options.filter((o:{is_correct:boolean})=>o.is_correct).map((o:{label:string})=>o.label)).toEqual(['B']);
});

test('instructor library keeps converted files with their PDF across reloads',async({page})=>{
  const user=await authenticatedInstructor(page);
  const outputs:{id:string;format:string;size:number;created:string;source:string}[]=[];
  await routeApi(page,(path,method)=>{
    if(path==='/auth/refresh')return {body:{access_token:'question-import-test-access',user}};
    if(path==='/auth/me')return {body:user};
    if(path==='/academic/courses')return {body:{data:[course]}};
    if(path==='/academic/semesters')return {body:[]};
    if(path==='/sheet-library')return {body:[{id:'sheet-1',courseId:course.id,name:'heart.pdf',kind:'MCQ',size:1234,created:'2026-12-11',outputs}]};
    if(path==='/sheet-library/sheet-1/convert'&&method==='POST'){
      outputs.push({id:'out-1',format:'MCQ',source:'conversion',created:'2026-12-12',size:123});
      return {body:outputs[0]};
    }
    if(path==='/sheet-library/sheet-1/outputs/out-1')return {body:{questions:[{question_text:'Heart question'}]}};
    return null;
  });
  await page.goto('/instructor/library');
  await page.getByRole('button',{name:/Cardiovascular Medicine/}).click();
  page.once('dialog',dialog=>void dialog.accept());
  await page.getByRole('button',{name:'Convert to JSON'}).click();
  await expect(page.getByText('Saved with this PDF · 1')).toBeVisible();
  await page.reload();
  await page.getByRole('button',{name:'Preview',exact:true}).click();
  await expect(page.getByLabel('Saved file preview')).toHaveValue(/Heart question/);
  await expect(page.getByRole('link',{name:'Review MCQs'})).toHaveAttribute('href',/source=sheet-1/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
