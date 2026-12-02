import {expect,Page,test} from '@playwright/test';

function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;}
const defaultPlan={dailyQuestionTarget:20,weeklyHoursTarget:10,dailyFlashcardTarget:20,preferences:{available_days:[1,2,3,4,5,6],rest_day:0,questions_minutes:30,flashcards_minutes:15},generatedAt:null as string|null,scheduleVersion:0};
const initialSession={id:'q1',scheduledDate:today(),itemType:'QUESTIONS',status:'PLANNED',targetCount:20,durationMinutes:30,metadata:{title:'Question practice',locked:false}};
async function setup(page:Page,generated=false){
 let plan={...defaultPlan,generatedAt:generated?'2026-12-01T12:00:00Z':null};let sessions=[{...initialSession}],generatedCalls=0,preferences:unknown;const updates:Record<string,unknown>[]=[];const requests:string[]=[];
 await page.addInitScript(()=>{localStorage.setItem('mdp-theme','dark');localStorage.setItem('mdp-locale','en');localStorage.removeItem('mdp_logged_out_at');});
 await page.route('**/api/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url()),path=url.pathname.split('/api/v1')[1];requests.push(`${req.method()} ${path}`);
  const respond=(body:unknown,status=200)=>route.fulfill({status,json:body});
  const user={id:'student-1',role:'STUDENT',full_name:'Eyad Student',email:'student@example.test',emailVerified:true,status:'ACTIVE'};
  if(path==='/auth/refresh')return respond({access_token:'test',user});if(path==='/auth/me')return respond(user);
  if(path==='/notifications/unread/count')return respond({count:2});
  if(path==='/notifications')return respond({data:[{id:url.searchParams.get('page')==='2'?'n2':'n1',title:url.searchParams.get('page')==='2'?'A second update':'Your lecture is ready',message:'Open your learning.',status:'UNREAD',created_at:'2026-12-01T12:00:00Z',target_url:'/bundles'}],total_pages:2});
  if(path.startsWith('/notifications/'))return respond({});
  if(path==='/bundles/mine'||path==='/catalog/bundles')return respond([]);
  if(path==='/study-plan/calendar')return respond({from:today(),to:today(),data:generated?sessions:[]});
  if(path==='/study-plan'&&req.method()==='PUT'){preferences=req.postDataJSON();const body=req.postDataJSON();plan={...plan,dailyQuestionTarget:body.daily_question_target,weeklyHoursTarget:body.weekly_hours_target,dailyFlashcardTarget:body.daily_flashcard_target,preferences:body.preferences};return respond(plan);}
  if(path==='/study-plan')return respond(plan);
  if(path==='/study-plan/preview')return respond({from:today(),to:today(),generated_count:52,replacing_planned:generated?12:0,preserved_locked:1,sample:sessions});
  if(path==='/study-plan/generate'){generatedCalls++;plan.generatedAt=new Date().toISOString();generated=true;return respond({from:today(),to:today(),data:sessions});}
  if(path==='/study-plan/items/q1'){const body=req.postDataJSON();updates.push(body);sessions=sessions.map(s=>({...s,...body,scheduledDate:body.scheduled_date||s.scheduledDate}));return respond(sessions[0]);}
  return respond({data:[]});
 });
 return {generatedCalls:()=>generatedCalls,preferences:()=>preferences,updates,requests};
}
async function noOverflow(page:Page){expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);}

test('plan setup validates budget and saves only after a review and confirmation',async({page})=>{
 const api=await setup(page);await page.goto('/study-plan');await expect(page.getByRole('heading',{name:'When can you study?'})).toBeVisible();
 await page.getByLabel('Hours available each week').fill('1');await page.getByRole('button',{name:'Choose my sessions'}).click();
 await expect(page.getByRole('button',{name:'Review my schedule'})).toBeDisabled();
 await page.getByRole('button',{name:'Back',exact:true}).click();await page.getByLabel('Hours available each week').fill('12');await page.getByRole('button',{name:'Choose my sessions'}).click();
 await page.getByLabel('Minutes for questions').fill('30.5');await expect(page.getByRole('button',{name:'Review my schedule'})).toBeDisabled();
 await page.getByLabel('Minutes for questions').fill('30');await page.getByRole('button',{name:'Review my schedule'}).click();
 await expect(page.getByRole('heading',{name:'Does this fit your week?'})).toBeVisible();expect(api.generatedCalls()).toBe(0);expect(api.preferences()).toMatchObject({weekly_hours_target:12,daily_question_target:20});
 await noOverflow(page);await page.getByRole('button',{name:'Save my schedule'}).click();
 await expect(page.getByRole('heading',{name:'Your week',exact:true})).toBeVisible();expect(api.generatedCalls()).toBe(1);
 await expect(page.getByRole('link',{name:'Open activity'})).toHaveAttribute('href','/assessments');
 await noOverflow(page);
 if(['chromium-desktop','chromium-mobile-small'].includes(test.info().project.name))await page.screenshot({path:test.info().outputPath('student-plan.png'),fullPage:true});
});

test('agenda completion and moving persist through their own actions; opening does not complete',async({page})=>{
 const api=await setup(page,true);await page.goto('/study-plan');await expect(page.getByRole('link',{name:'Open activity'})).toHaveAttribute('href','/assessments');expect(api.updates).toEqual([]);
 await page.getByRole('button',{name:'Move',exact:true}).click();const field=page.getByLabel('Move to');await expect(field).toHaveAttribute('min',today());await page.getByRole('button',{name:'Save date'}).click();await expect.poll(()=>api.updates.length).toBe(1);expect(api.updates[0]).toEqual({scheduled_date:today()});
 await page.getByRole('button',{name:'Mark done'}).click();await expect(page.getByRole('button',{name:'Undo done'})).toBeVisible();expect(api.updates[1]).toEqual({status:'COMPLETED'});await expect(page.getByRole('button',{name:'Move',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'Undo done'}).click();await expect(page.getByRole('button',{name:'Mark done'})).toBeVisible();await noOverflow(page);
});

test('failed plan preview retains editable values and never generates a schedule',async({page})=>{
 const api=await setup(page,true);await page.route('**/study-plan/preview',route=>route.fulfill({status:503,json:{message:'Preview temporarily unavailable'}}));await page.goto('/study-plan');
 await page.getByRole('button',{name:'Change my plan'}).click();await page.getByLabel('Hours available each week').fill('14');await page.getByRole('button',{name:'Choose my sessions'}).click();await page.getByLabel('Questions per study day').fill('22');await page.getByRole('button',{name:'Review my schedule'}).click();await expect(page.getByRole('alert').filter({hasText:'Preview temporarily unavailable'})).toBeVisible();await expect(page.getByLabel('Questions per study day')).toHaveValue('22');expect(api.generatedCalls()).toBe(0);
 await page.getByRole('button',{name:'Keep my current schedule'}).click();await expect(page.getByRole('heading',{name:'Your week',exact:true})).toBeVisible();
});

test('bell contains notifications and legacy page opens it without restoring a full inbox',async({page})=>{
 const api=await setup(page);await page.goto('/notifications');await expect(page).toHaveURL(/dashboard\?notifications=1/);const panel=page.getByRole('dialog',{name:'Notifications',exact:true});await expect(panel).toBeVisible();await expect(page.getByRole('heading',{name:'Notifications',exact:true})).toHaveCount(0);
 await expect(panel.getByRole('button',{name:'Load more'})).toBeVisible();await panel.getByRole('button',{name:'Load more'}).click();await expect(panel.getByText('A second update',{exact:true})).toBeVisible();await expect(panel.getByRole('button',{name:'Load more'})).toHaveCount(0);await panel.getByRole('button',{name:'Delete notification Your lecture is ready'}).click();await expect.poll(()=>api.requests.includes('DELETE /notifications/n1')).toBe(true);await expect(panel.getByText('Your lecture is ready')).toHaveCount(0);
 await panel.getByRole('button',{name:'Close notifications'}).click();await expect(panel).toBeHidden();await expect(page.getByRole('button',{name:/unread notifications/})).toBeFocused();await noOverflow(page);
});

test('primary navigation groups practice and removes discarded destinations',async({page})=>{
 await setup(page);await page.goto('/dashboard');await expect(page.getByRole('heading',{name:/Your study desk/})).toBeVisible();
 const nav=page.getByRole('navigation',{name:'Primary navigation'});const menu=page.getByRole('button',{name:'Open menu',exact:true});if(await menu.isVisible())await menu.click();
 await nav.locator('summary').filter({hasText:'Practice'}).click();await expect(nav.getByRole('link',{name:'Mock Exams',exact:true})).toBeVisible();await expect(nav.getByRole('link',{name:'Questions',exact:true})).toHaveAttribute('href','/assessments');
 await expect(nav.getByRole('link',{name:/Analytics|Notifications|Study Guides/})).toHaveCount(0);await noOverflow(page);await page.keyboard.press('Escape');
});

test('keyboard skip link appears on focus and stays hidden during pointer interaction',async({page})=>{
 await setup(page,true);await page.goto('/study-plan');await expect(page.getByRole('heading',{name:'Your week',exact:true})).toBeVisible();
 const skip=page.locator('.pp-skip-to-content');await expect(skip).toHaveCSS('clip-path','inset(50%)');
 await page.keyboard.press('Tab');await expect(skip).toBeFocused();await expect(skip).not.toHaveCSS('clip-path','inset(50%)');
 await page.getByRole('heading',{name:'Study Plan',exact:true}).click();await expect(skip).toHaveCSS('clip-path','inset(50%)');await noOverflow(page);
});

test('notification navigation does not wait for the read acknowledgement',async({page})=>{
 await setup(page);let releaseRead=()=>{};const pendingRead=new Promise<void>(resolve=>{releaseRead=resolve;});
 await page.route('**/notifications/n1',async route=>{await pendingRead;await route.fulfill({json:{}}).catch(()=>{});});
 await page.goto('/dashboard');await page.getByRole('button',{name:'2 unread notifications'}).click();
 try{await page.getByRole('dialog',{name:'Notifications',exact:true}).getByRole('button',{name:/Your lecture is ready Open your learning/}).click();await expect(page).toHaveURL(/\/bundles$/);}finally{releaseRead();}
});
