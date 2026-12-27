import { expect, Page, test } from '@playwright/test';

const bundle = {id:'bundle-1',slug:'cardiac-semester-3',title:'Cardiac Foundations',description:'Understand the heart, then put your knowledge into practice.',academicYear:2,semesterNumber:3,status:'PUBLISHED',isFree:true,accessible:true,read_only:false};
const lecture = {id:'lecture-1',title:'Cardiac cycle',lectureNumber:1,question_count:12,mcq_count:12,flashcard_deck_count:1,resource_count:1,isPublished:true,topics:[{id:'topic-1',topicName:'Cardiac output',mcq_count:12}]};
const course = {id:'course-1',courseCode:'CARD301',courseName:'Cardiovascular Medicine',semester:{semesterNumber:3},weeks:[{id:'week-1',weekNumber:1,title:'Cardiac foundations',lectures:[lecture]}],locked_weeks:[{week_number:2}]};
const saved = {question_id:'question-1',question_text:'Which valve opens during ventricular ejection?',explanation:'The aortic valve opens when left ventricular pressure exceeds aortic pressure.',difficulty:'MEDIUM',test_title:'Cardiac practice',course_name:course.courseName,lecture_title:lecture.title,is_hard:true,is_flagged:true,student_was_correct:false,selected_option_id:'b',saved_at:'2026-12-01T10:00:00Z',options:[{id:'a',option_text:'Aortic valve',is_correct:true,display_order:1,explanation:null},{id:'b',option_text:'Mitral valve',is_correct:false,display_order:2,explanation:null}]};

async function install(page:Page, theme:'light'|'dark', locked=false) {
  let contentRequests=0; const requests:string[]=[];
  await page.addInitScript(({theme})=>{localStorage.removeItem('mdp_logged_out_at');localStorage.setItem('mdp-theme',theme);localStorage.setItem('mdp-locale','en');},{theme});
  await page.route('**/api/v1/**',async route=>{
    const req=route.request();const endpoint=new URL(req.url()).pathname.split('/api/v1')[1]; requests.push(endpoint);
    const respond=(body:unknown,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    const user={id:'student-1',email:'student@example.test',full_name:'Eyad Student',role:'STUDENT',status:'ACTIVE',emailVerified:true,current_semester:3};
    if(endpoint==='/auth/refresh')return respond({access_token:'student-preview-token',user});
    if(endpoint==='/auth/me')return respond(user);
    if(endpoint==='/study-plan/calendar')return respond({data:[]});
    if(endpoint==='/catalog/bundles')return respond([]);
    if(endpoint==='/notifications/unread/count')return respond({count:0});
    if(endpoint==='/dashboard/student')return respond({courses:[{id:'progress-1',completionPercentage:'50',lecturesCompleted:3,totalLectures:6,course}],questions:{attempts:48,correct_attempts:36,accuracy:'75',bookmarked:1},essay_cases:{solved:4},flashcards:{reviewed:20,mastered:10,due:7},clinical_momentum:{study_streak:4,study_minutes:180,xp:240,level:3,level_progress:40},weekly_activity:[],topic_mastery:[{id:'topic-1',course_name:course.courseName,mastery:75,questions_attempted:12}],recent_attempts:[]});
    if(endpoint==='/bundles/mine')return respond([{...bundle,...locked?{accessible:false,payment_required:true,access_status:'PENDING_PAYMENT',isFree:false,priceAmount:'250',priceCurrency:'EGP'}:{}}]);
    if(endpoint==='/bundles/bundle-1/content'){contentRequests++;return respond({bundle,courses:[course],past_exams:[],totals:{courses:1,weeks:1,lectures:1,questions:12,flashcard_decks:1,resources:1,past_exams:0}});}
    if(endpoint==='/student/studio/questions')return respond({data:[saved],total:1,filter:'ALL'});
    if(endpoint==='/academic/courses')return respond({data:[course]});
    if(endpoint==='/academic/courses/course-1')return respond(course);
    if(endpoint==='/academic/lectures/lecture-1/resources')return respond([]);
    if(endpoint==='/progress/lectures/lecture-1')return respond({lectureId:'lecture-1',isCompleted:false,completionPercentage:'0',timeSpentMinutes:0});
    if(endpoint.startsWith('/notebook/notes'))return respond({data:[]});
    return respond({data:[]});
  });
  return {contentRequests:()=>contentRequests,requests};
}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth>document.documentElement.clientWidth+1)).toBe(false);}
async function capture(page:Page,name:string){if(test.info().project.name==='chromium-desktop'||test.info().project.name==='chromium-mobile-small')await page.screenshot({path:test.info().outputPath(`${name}.png`),fullPage:true});}

for(const theme of ['light','dark'] as const){
 test(`student dashboard connects real learning with only a study flame and no analytics in ${theme}`,async({page})=>{
   const api=await install(page,theme);await page.goto('/dashboard');
   await expect(page.getByRole('heading',{name:'Your study desk, Eyad'})).toBeVisible();
   await expect(page.getByRole('link',{name:'Continue learning',exact:true})).toHaveAttribute('href','/bundles?bundle=cardiac-semester-3&tab=curriculum');
   await expect(page.getByRole('link',{name:'Set up my plan'})).toBeVisible();
   await expect(page.locator('.student-continue p')).toHaveCSS('font-size','16px');
   const contrast=await page.locator('.student-continue .student-primary').evaluate(element=>{
    const style=getComputedStyle(element);
    const luminance=(color:string)=>{const rgb=color.match(/\d+(\.\d+)?/g)!.slice(0,3).map(Number).map(n=>{const v=n/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return .2126*rgb[0]+.7152*rgb[1]+.0722*rgb[2];};
    const a=luminance(style.color),b=luminance(style.backgroundColor);return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   });expect(contrast).toBeGreaterThanOrEqual(4.5);

   await expect(page.locator('.student-progress-anchor,.forensic-watermark')).toHaveCount(0);
   await expect(page.getByRole('button',{name:/achievements|your progress/i})).toHaveCount(0);
   expect(api.requests.filter(path=>/analytics|readiness|achievements/.test(path))).toEqual([]);
   await noOverflow(page);
   const profile=await page.locator('.pp-profile').boundingBox();
   expect(profile).not.toBeNull();expect(profile!.x).toBeGreaterThanOrEqual(0);expect(profile!.x+profile!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
   await expect(page.locator('.study-flame')).toContainText('4 days in a row');
   await capture(page,`student-dashboard-${theme}`);
 });
 test(`bundle map keeps hierarchy, bundle context and locked weeks in ${theme}`,async({page})=>{
   await install(page,theme);await page.goto('/bundles?bundle=cardiac-semester-3&tab=overview');
   const map=page.getByRole('region',{name:'Bundle curriculum map'});
   await expect(map.getByRole('heading',{name:'Cardiovascular Medicine'})).toBeVisible();
   await expect(map.getByText('Week 1 · Cardiac foundations')).toBeVisible();
   await expect(map.getByRole('link',{name:'Cardiac cycle'})).toHaveAttribute('href',/bundle=bundle-1/);
   await noOverflow(page);await capture(page,`student-bundle-${theme}`);
   await map.getByRole('button',{name:'Open course'}).click();
   await expect(page).toHaveURL(/tab=curriculum/);
   await expect(page.getByRole('button',{name:/Week 1: Cardiac foundations/})).toHaveAttribute('aria-expanded','true');
   await expect(page.getByRole('region',{name:'Week 2 locked'})).toBeVisible();
   await noOverflow(page);
 });
}
test('Studio filters and answer disclosure remain usable',async({page})=>{
 await install(page,'dark');await page.goto('/studio');
 await page.getByRole('button',{name:/Hard 1/}).click();
 await expect(page.getByRole('button',{name:/Hard 1/})).toHaveAttribute('aria-pressed','true');
 const summary=page.getByRole('button',{name:/Which valve opens/});
 await summary.click();await expect(summary).toHaveAttribute('aria-expanded','true');
 await expect(page.getByText(saved.explanation,{exact:true})).toBeVisible();
 await page.getByRole('textbox',{name:'Search Studio'}).fill('unrelated');
 await expect(page.getByRole('heading',{name:'No saved questions match your search'})).toBeVisible();await noOverflow(page);
});
test('payment-locked bundle never loads its curriculum',async({page})=>{
 const api=await install(page,'light',true);await page.goto('/bundles?bundle=cardiac-semester-3');
 await expect(page.getByRole('heading',{name:'Payment required'})).toBeVisible();expect(api.contentRequests()).toBe(0);await noOverflow(page);
});
test('practice scope retains topic selection and generation request',async({page})=>{
 await install(page,'light');let body:Record<string,unknown>|undefined;
 await page.route('**/tests/practice/generate',async route=>{body=route.request().postDataJSON();await route.fulfill({status:409,json:{message:'Test request recorded without starting an attempt.'}});});
 await page.goto('/assessments');await expect(page.getByRole('heading',{name:'2 · Set up your practice'})).toBeVisible();
 await page.locator('.academic-week').getByText('Week 1',{exact:true}).click();
 await page.locator('.academic-choice').filter({hasText:'Cardiac output'}).getByRole('checkbox').check();
 await page.getByRole('link',{name:'Review setup'}).click();
 await expect(page).toHaveURL(/#practice-settings$/);
 await page.getByRole('button',{name:'Generate practice quiz'}).click();
 await expect.poll(()=>body?.topic_ids).toEqual(['topic-1']);expect(body?.bundle_id).toBe('bundle-1');expect(body?.test_mode).toBe('TUTOR');await noOverflow(page);await capture(page,'student-practice-light');
});


test('Arabic student actions and due-review copy are translated',async({page})=>{
 await install(page,'light');await page.addInitScript(()=>localStorage.setItem('mdp-locale','ar'));
 await page.goto('/dashboard');await expect(page.locator('html')).toHaveAttribute('dir','rtl');
 await expect(page.getByRole('link',{name:'تابع التعلّم',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'مكتب دراستك, Eyad'})).toBeVisible();
 await noOverflow(page);
});
test('dashboard request failure shows retry without invented progress totals',async({page})=>{
 await install(page,'light');await page.route('**/bundles/mine',route=>route.fulfill({status:503,json:{message:'Dashboard temporarily unavailable'}}));
 await page.goto('/dashboard');await expect(page.getByRole('alert').filter({hasText:'Dashboard temporarily unavailable'})).toBeVisible();
 await expect(page.getByRole('button',{name:'Retry',exact:true})).toBeVisible();
 await expect(page.getByRole('heading',{name:'Clinical Momentum'})).toHaveCount(0);
 await expect(page.getByRole('link',{name:'Continue learning',exact:true})).toHaveCount(0);
});


test('lecture study guide preserves its bundle boundary and return path',async({page})=>{
 await install(page,'light');let outsideRequests=0;
 await page.route('**/bundles/mine',route=>route.fulfill({json:[bundle,{...bundle,id:'other-bundle',slug:'other-bundle',title:'Other bundle'}]}));
 await page.route('**/bundles/other-bundle/content',async route=>{outsideRequests++;await route.fulfill({json:{courses:[{...course,id:'other-course',courseName:'Unrelated course'}]}});});
 await page.goto('/guidelines?bundle=bundle-1&course=course-1&lecture=lecture-1');
 await expect(page.locator('.guide-hero').getByRole('heading',{name:'Cardiac cycle'})).toBeVisible();
 await expect(page.getByRole('navigation',{name:'Breadcrumb'}).getByRole('link',{name:'Cardiac Foundations'})).toHaveAttribute('href','/bundles?bundle=cardiac-semester-3&tab=curriculum');
 expect(outsideRequests).toBe(0);await noOverflow(page);
});

test('enrolled bundle keeps its question bank after a different Home semester was selected',async({page})=>{
  await install(page,'light');
  await page.goto('/bundles?semester=1&bundle=cardiac-semester-3&tab=questions');
  await expect(page.getByRole('heading',{name:'Create your MCQ practice'})).toBeVisible();
  await page.getByLabel('Filter courses, weeks, or lectures').fill('missing topic');
  await page.getByRole('button',{name:'Clear search',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Create your MCQ practice'})).toBeVisible();
});

test('long bundle names leave the label and refresh control clear',async({page})=>{
 await install(page,'dark');
 await page.goto('/bundles');
 const picker=page.locator('.bundle-switcher select');
 await expect(picker).toBeVisible();
 await picker.evaluate((select:HTMLSelectElement)=>{select.options[0].text='Elite Doctor ( Neurology & psychiatry ) · Semester 7'});
 for(const width of [360,650,820,1440]){
   await page.setViewportSize({width,height:880});
   await expect.poll(()=>picker.evaluate(select=>{
     const a=select.previousElementSibling!.getBoundingClientRect(),b=select.getBoundingClientRect(),c=document.querySelector('.student-refresh')!.getBoundingClientRect();
     return (a.right<=b.left||a.bottom<=b.top)&&(b.right<=c.left||b.top>=c.bottom||b.bottom<=c.top)&&b.right<=innerWidth;
   })).toBe(true);
 }
});

test('opening bundles settles its address once without loading the page again',async({page})=>{
 await install(page,'light');let documents=0,moves=0;
 page.on('request',request=>{if(request.isNavigationRequest())documents++;else if(request.url().includes('tab=overview'))moves++;});
 await page.goto('/bundles');await expect(page).toHaveURL(/tab=overview/);
 await expect(page.locator('.bundle-switcher select')).toBeVisible();await page.waitForLoadState('networkidle');
 expect(documents).toBe(1);expect(moves).toBe(1);
});
