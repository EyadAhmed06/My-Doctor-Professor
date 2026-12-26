import { expect, test, Page } from '@playwright/test';

const bundle = { id: 'bundle-1', slug: 'medical', title: 'Orthopedics & Rheumatology', academicYear: 4, semesterNumber: 7, status: 'PUBLISHED', isFree: true, accessible: true };
const exams = [
  { id: 'practice-1', title: 'Fractures revision', description: 'Orthopedics · Week 3 · 25 MCQs', testType: 'CUSTOM', durationMinutes: null, totalMarks: '25.00' },
  { id: 'practice-2', title: 'Shoulder timed check', description: 'Orthopedics · Week 4 · 20 MCQs', testType: 'CUSTOM', durationMinutes: 30, totalMarks: '20.00' },
  { id: 'exam-1', title: 'End-of-round exam', description: 'Instructor assessment', testType: 'COURSE', durationMinutes: 60, totalMarks: '40.00' },
];
async function setup(page: Page, theme: string) {
  await page.addInitScript(theme => { localStorage.setItem('mdp-theme', theme); localStorage.setItem('mdp-locale','en'); localStorage.removeItem('mdp_logged_out_at'); },theme);
  const writes: unknown[] = [];
  const notices = [1,2,3].map(number => ({ id: `notice-${number}`, title: 'Study plan reminder', message: `You have ${57-number} planned sessions due. Open your calendar to choose what to study and reschedule sessions that no longer fit your day.`, target_url:'/study-plan/calendar',notification_type:'STUDY_PLAN_REMINDER',status:'UNREAD',created_at:`2026-12-0${number}T12:00:00Z` }));
  await page.route('**/*',async route => {
    const request=route.request(); const url=new URL(request.url());
    if (!url.pathname.includes('/api/v1') && url.port !== '3000') return route.fallback();
    const endpoint=url.pathname.split('/api/v1').pop() || '/';
    const headers={'access-control-allow-origin':request.headers().origin || 'http://127.0.0.1:3001','access-control-allow-credentials':'true','access-control-allow-headers':'authorization,content-type','access-control-allow-methods':'GET,POST,PUT,DELETE,OPTIONS'};
    if(request.method()==='OPTIONS') return route.fulfill({status:204,headers});
    const respond=(body:unknown)=>route.fulfill({json:body,headers});
    const user={id:'student-1',full_name:'Medical Student',email:'student@example.test',role:'STUDENT',status:'ACTIVE',emailVerified:true};
    if(endpoint==='/auth/refresh')return respond({access_token:'test-token',user});
    if(endpoint==='/auth/me')return respond(user);
    if(endpoint==='/notifications/unread/count')return respond({count:3});
    if(endpoint.startsWith('/notifications'))return respond({data:notices,total_pages:1});
    if(endpoint==='/catalog/bundles')return respond([]);
    if(endpoint==='/bundles/mine')return respond([bundle]);
    if(endpoint==='/bundles/bundle-1/content')return respond({bundle,courses:[{id:'course-1',courseName:'Orthopedics & Rheumatology',courseCode:'ORTH701',weeks:[{id:'week-3',weekNumber:3,title:'Upper limb injuries',lectures:[{id:'lecture-1',title:'Fracture humerus and shoulder instability',lectureNumber:1,mcq_count:25,question_count:25,topics:[{id:'topic-1',topicName:'Shoulder instability',mcq_count:25},{id:'topic-locked',topicName:'Locked topic',mcq_count:10,isLocked:true}],flashcard_deck_count:0,resource_count:1}]}]}],past_exams:exams,totals:{courses:1,weeks:1,lectures:1,questions:25,flashcard_decks:0,resources:1,past_exams:3}});
    if(endpoint==='/test-launch/results')return respond({data:[]});
    if(endpoint.startsWith('/test-launch/')){const selected=exams.find(item=>endpoint.endsWith(item.id))!;return respond({test:selected,question_count:25,mcq_count:25,is_final:false,timed_available:Boolean(selected.durationMinutes),launch_ready:true,active_attempt:null,issues:[]});}
    if(endpoint==='/tests/practice/practice-1/name'){writes.push(request.postDataJSON());return respond({id:'practice-1',title:request.postDataJSON().title});}
    if(endpoint==='/tests/practice/generate'){writes.push(request.postDataJSON());return respond({test:{id:'test-1'},attempt:{id:'attempt-1'}});}
    return respond({});
  });
  return writes;
}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1)).toBe(true);}

for(const theme of ['dark','light']) {
  test(`week builder keeps selections and names readable in ${theme}`,async({page})=>{
    const writes=await setup(page,theme);
    await page.goto('/bundles?bundle=medical&tab=questions');
    await expect(page.getByRole('heading',{name:'Create your MCQ practice'})).toBeVisible();
    await expect(page.getByText('Build a 0-MCQ practice quiz')).toHaveCount(0);
    await expect(page.locator('.practice-course-heading [data-subject=musculoskeletal]')).toHaveCount(1);
    const week=page.locator('.practice-week-card');
    await week.locator(':scope > summary').click();
    await week.getByRole('checkbox',{name:'Select available questions in Week 3'}).check();
    await expect(page.getByText('Your 25-question practice quiz is ready')).toBeVisible();
    await week.locator('.practice-topic-disclosure > summary').click();
    await expect(week.getByRole('checkbox',{name:/Locked topic/})).toBeDisabled();
    await page.getByRole('textbox',{name:/Practice name/}).fill('Upper limb revision');
    await noOverflow(page);
    await page.screenshot({path:test.info().outputPath(`practice-builder-${theme}.png`),fullPage:true});
    await page.getByRole('button',{name:'Start Tutor',exact:true}).click();
    await expect.poll(()=>writes.length).toBe(1);
    expect(writes[0]).toMatchObject({title:'Upper limb revision',question_count:25,topic_ids:['topic-1']});
  });

  test(`practice library differentiates sessions and saves a new name in ${theme}`,async({page})=>{
    const writes=await setup(page,theme);
    await page.goto('/past-exams?bundle=bundle-1&test=practice-1');
    await expect(page.getByRole('heading',{name:'Fractures revision'})).toBeVisible();
    await page.getByRole('button',{name:'My practices',exact:true}).click();
    await expect(page.locator('.session-library-list>button')).toHaveCount(2);
    await page.getByRole('button',{name:'Rename practice',exact:true}).click();
    await page.getByRole('textbox',{name:'Practice name',exact:true}).fill('Orthopedics · Tuesday review');
    await page.getByRole('button',{name:'Save name',exact:true}).click();
    await expect(page.getByRole('heading',{name:'Orthopedics · Tuesday review'})).toBeVisible();
    expect(writes[0]).toEqual({title:'Orthopedics · Tuesday review'});
    await page.getByRole('button',{name:/^Tutor mode/}).click();
    await expect(page.getByRole('button',{name:'Start practice',exact:true})).toBeEnabled();
    const metrics=await page.locator('.exam-launch-metrics small').evaluateAll(nodes=>nodes.map(node=>parseFloat(getComputedStyle(node).fontSize)));
    expect(metrics.every(size=>size>=14)).toBe(true);
    await noOverflow(page);
    await page.screenshot({path:test.info().outputPath(`practice-library-${theme}.png`),fullPage:true});
  });
}

test('notification reminders group by purpose, wrap their message and keep a clear destination',async({page})=>{
  await setup(page,'dark');await page.goto('/past-exams?bundle=bundle-1');
  await page.getByRole('button',{name:'3 unread notifications',exact:true}).click();
  const inbox=page.getByRole('dialog',{name:'Notifications',exact:true});
  await expect(inbox.locator('article')).toHaveCount(1);
  await expect(inbox).toContainText('3 updates');
  await expect(inbox).toContainText('reschedule sessions that no longer fit your day.');
  await expect(inbox.locator('p')).toHaveCSS('white-space','normal');
  await expect(inbox).toContainText('Open calendar');
  await noOverflow(page);
  await page.screenshot({path:test.info().outputPath('notification-inbox.png')});
  await inbox.getByRole('button',{name:/Study plan reminder/}).first().click();
  await expect(page).toHaveURL(/study-plan\/calendar$/);
});

test('session cards separate duration labels and values at readable sizes',async({page})=>{
  await setup(page,'dark');
  await page.goto('/assessments');
  await page.getByRole('button',{name:'Past Exams',exact:true}).click();
  const card=page.locator('.real-exam-card').first();
  await expect(card.getByRole('button',{name:'Start practice',exact:true})).toBeVisible();
  const label=await card.locator('dt').first().boundingBox();
  const value=await card.locator('dd').first().boundingBox();
  expect(label!.y+label!.height).toBeLessThanOrEqual(value!.y+1);
  await expect(card.locator('dt').first()).toHaveCSS('font-size','14px');
  await noOverflow(page);
  await page.screenshot({path:test.info().outputPath('session-cards.png'),fullPage:true});
});
