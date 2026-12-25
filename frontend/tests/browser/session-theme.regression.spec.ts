import { expect, test } from '@playwright/test';

function endpointOf(url: string) {
  const pathname = new URL(url).pathname;
  const marker = '/api/v1';
  const index = pathname.indexOf(marker);
  return index >= 0 ? pathname.slice(index + marker.length) || '/' : pathname;
}

const returningUser = {
  id: 'student-returning',
  email: 'eyad@example.test',
  full_name: 'Eyad Student',
  role: 'STUDENT',
  status: 'ACTIVE',
  emailVerified: true,
};

const corsHeaders = {
  'access-control-allow-origin': 'http://127.0.0.1:3001',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'authorization,content-type',
  'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
};

test('existing dark palette remains unchanged on public auth pages', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('mdp-theme', 'dark'));
  await page.goto('/login');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(6, 9, 25)');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--teal').trim())).toBe('#48d2c7');
  await expect.poll(() => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--violet').trim())).toBe('#8655ff');
});

test('returning authenticated user sees continue actions on Home without logging in again', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('mdp-theme', 'light');
    localStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_access_token');
    localStorage.setItem('mdp_refresh_token', 'legacy-refresh-that-must-be-removed');
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!['fetch', 'xhr'].includes(request.resourceType())) return route.fallback();
    const endpoint = endpointOf(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
    if (endpoint === '/auth/refresh') {
      return route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify({ access_token: 'returning-user-token', user: returningUser }) });
    }
    if (endpoint === '/auth/me') {
      return route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify(returningUser) });
    }
    return route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/');
  await expect(page.getByRole('link', { name: /Continue learning/i })).toBeVisible();
  await expect.poll(() => page.getByRole('link', { name: /Open workspace/i }).count()).toBeGreaterThan(0);
  await expect.poll(() => page.getByText(/Signed in as Eyad/i).count()).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: /^Log in$/i })).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdp_access_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mdp_access_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdp_refresh_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mdp_refresh_token'))).toBeNull();
});

test('returning browser restores access through refresh endpoint without a JS refresh credential', async ({ page }) => {
  let refreshCalls = 0;
  await page.addInitScript(() => {
    localStorage.setItem('mdp-theme', 'light');
    localStorage.removeItem('mdp_access_token');
    localStorage.removeItem('mdp_refresh_token');
    sessionStorage.removeItem('mdp_access_token');
    sessionStorage.removeItem('mdp_refresh_token');
  });

  await page.route('**/*', async (route) => {
    const request = route.request();
    if (!['fetch', 'xhr'].includes(request.resourceType())) return route.fallback();
    const endpoint = endpointOf(request.url());
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: corsHeaders });
    if (endpoint === '/auth/refresh') {
      refreshCalls += 1;
      expect(request.postDataJSON()).toEqual({});
      return route.fulfill({
        status: 200,
        headers: corsHeaders,
        contentType: 'application/json',
        body: JSON.stringify({ access_token: 'rotated-access-token', refresh_token: 'body-fallback-not-stored', user: returningUser }),
      });
    }
    if (endpoint === '/auth/me') {
      return route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: JSON.stringify(returningUser) });
    }
    return route.fulfill({ status: 200, headers: corsHeaders, contentType: 'application/json', body: '{}' });
  });

  await page.goto('/');
  await expect(page.getByRole('link', { name: /Continue learning/i })).toBeVisible();
  expect(refreshCalls).toBeGreaterThan(0);
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mdp_access_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdp_access_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('mdp_refresh_token'))).toBeNull();
  await expect.poll(() => page.evaluate(() => sessionStorage.getItem('mdp_refresh_token'))).toBeNull();
});
async function signedOutJourney(page: import('@playwright/test').Page) {
  await page.addInitScript(()=>{if(!localStorage.getItem('mdp-theme'))localStorage.setItem('mdp-theme','dark');});
  // Playwright presses while the home page's smooth scroll is still moving, so WebKit
  // sees the press and the release on different elements. A finger stops the scroll first.
  await page.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{document.documentElement.style.scrollBehavior='auto';}));
  await page.route('**/api/v1/**', async route => {
    const path=endpointOf(route.request().url());
    const headers={...corsHeaders,'access-control-allow-origin':new URL(page.url()==='about:blank'?'http://127.0.0.1:3001':page.url()).origin};
    if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(path==='/auth/google/config')return route.fulfill({status:200,headers,json:{enabled:false,client_id:null}});
    return route.fulfill({status:401,headers,json:{message:'Signed out'}});
  });
}

test('semester discovery carries a selected destination into account creation',async({page})=>{
  await signedOutJourney(page);await page.goto('/');
  await page.getByRole('button',{name:'Year 3',exact:true}).click();
  await page.getByRole('button',{name:'Semester 6',exact:true}).click();
  const create=page.getByRole('link',{name:'Create account',exact:true});
  const href=await create.getAttribute('href');const params=new URL(href!,'http://127.0.0.1:3001').searchParams;
  expect(params.get('semester')).toBe('6');expect(params.get('next')).toBe('/bundles?stage=3&semester=6');
  await page.screenshot({path:test.info().outputPath('journey-home.png'),fullPage:true,scale:'css'});
  await create.click();await expect(page.getByRole('heading',{name:'Build your study space'})).toBeVisible();
  await expect(page.locator('.auth-destination-note')).toContainText('Semester 6');
  await expect(page.locator('.auth-first-load,.home-first-load')).toHaveCount(0);
  await expect(page.getByLabel('Full name')).toBeEditable();
});

test('signup preserves credentials, phone and semester when navigating between steps',async({page})=>{
  await signedOutJourney(page);await page.goto('/register?semester=3&next=%2Fbundles%3Fsemester%3D3');
  // The mocked optional provider removes its loading control and divider asynchronously.
  // Wait for that layout change before interacting with the mobile form.
  await expect(page.locator('.google-auth-unavailable-marker')).toHaveCount(1);
  await expect(page.getByRole('button',{name:'Continue',exact:true})).toBeEnabled();
  await page.getByLabel('Full name',{exact:true}).fill('Test Learner');
  await page.getByLabel('Email address',{exact:true}).fill('learner@example.test');
  await page.getByLabel('Password',{exact:true}).fill('StudyPass123');
  await page.getByLabel('Confirm password',{exact:true}).fill('StudyPass123');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Make it yours, Test.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Make it yours, Test.'})).toBeFocused();
  await page.getByRole('textbox',{name:'Local phone number'}).fill('01012345678');
  await page.getByRole('radio',{name:'Semester 4',exact:true}).check();
  await page.getByRole('button',{name:'Back',exact:true}).click();
  await expect(page.getByLabel('Password',{exact:true})).toHaveValue('StudyPass123');
  await page.getByRole('button',{name:'Continue',exact:true}).click();
  await expect(page.getByRole('textbox',{name:'Local phone number'})).toHaveValue('01012345678');
  await expect(page.getByRole('radio',{name:'Semester 4',exact:true})).toBeChecked();
  await expect(page.getByRole('textbox',{name:'Local phone number'})).toHaveAttribute('required','');
  await page.screenshot({path:test.info().outputPath('journey-register-profile.png'),fullPage:true,scale:'css'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('Google onboarding still requires phone and semester without another password step',async({page})=>{
  await signedOutJourney(page);
  await page.addInitScript(()=>sessionStorage.setItem('mdp_google_onboarding',JSON.stringify({requires_onboarding:true,onboarding_token:'local-test-onboarding',profile:{full_name:'Google Learner',email:'google@example.test',picture:null}})));
  await page.goto('/register?provider=google&semester=5');
  await expect(page.getByRole('heading',{name:'Make it yours, Google.'})).toBeVisible();
  await expect(page.getByRole('textbox',{name:'Local phone number'})).toHaveAttribute('required','');
  await expect(page.getByRole('radio',{name:'Semester 5',exact:true})).toBeChecked();
  await expect(page.getByLabel('Password',{exact:true})).toHaveCount(0);
  await expect(page.getByRole('button',{name:'Create account',exact:true})).toBeVisible();
});


test('login is immediately usable and preserves input after a rejected sign-in',async({page})=>{
  await signedOutJourney(page);await page.goto('/login?next=%2Fbundles%3Fsemester%3D3&semester=3');
  await page.getByLabel('Email address',{exact:true}).fill('learner@example.test');
  await page.getByLabel('Password',{exact:true}).fill('TestPassword123');
  await page.getByRole('button',{name:'Show password',exact:true}).click();
  await expect(page.getByLabel('Password',{exact:true})).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Hide password',exact:true}).click();
  await page.getByRole('button',{name:'Log in',exact:true}).click();
  await expect(page.locator('.login-form .form-error')).toContainText('Signed out');
  await expect(page.getByLabel('Email address',{exact:true})).toHaveValue('learner@example.test');
  await expect(page.getByLabel('Password',{exact:true})).toHaveValue('TestPassword123');
  await expect(page.getByRole('link',{name:'Create an account',exact:true})).toHaveAttribute('href','/register?next=%2Fbundles%3Fsemester%3D3&semester=3');
  await page.screenshot({path:test.info().outputPath('journey-login-error.png'),fullPage:true,scale:'css'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});

test('public auth supports light theme and reduced motion without console exceptions',async({page})=>{
  const exceptions:string[]=[];const consoleErrors:string[]=[];const speculativeRscRequests:string[]=[];
  // This journey uses document navigation/reload only. Any RSC fetch here is
  // speculative work that can be interrupted when WebKit leaves the document.
  page.on('request',request=>{if(new URL(request.url()).searchParams.has('_rsc'))speculativeRscRequests.push(request.url());});
  page.on('pageerror',error=>exceptions.push(error.message));
  page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
  // Recovery renders before session restoration finishes. Let the mocked
  // refresh response finish before document navigation so WebKit does not
  // report an interrupted old-document fetch as an access-control exception.
  const loadDocument=async(action:()=>Promise<unknown>)=>{
    const refresh=page.waitForResponse(response=>endpointOf(response.url())==='/auth/refresh'&&response.request().method()==='POST');
    await action();
    await (await refresh).finished();
  };
  await signedOutJourney(page);await page.emulateMedia({reducedMotion:'reduce'});
  await loadDocument(()=>page.goto('/login'));await expect(page.getByLabel('Email address',{exact:true})).toBeEditable();
  await expect(page.locator('.auth-first-load')).toHaveCount(0);
  await expect(page.locator('.login-card')).toHaveCSS('animation-name','none');
  await page.screenshot({path:test.info().outputPath('journey-login.png'),fullPage:true,scale:'css'});
  await loadDocument(()=>page.goto('/forgot-password?next=%2Fbundles%3Fsemester%3D3'));
  await expect(page.getByRole('heading',{name:'Recover your account'})).toBeVisible();
  await expect(page.getByRole('link',{name:'Back to login'})).toHaveAttribute('href','/login?next=%2Fbundles%3Fsemester%3D3&semester=3');
  await page.screenshot({path:test.info().outputPath('journey-recovery.png'),fullPage:true,scale:'css'});
  await page.evaluate(()=>localStorage.setItem('mdp-theme','light'));await loadDocument(()=>page.reload());
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:test.info().outputPath('journey-recovery-light.png'),fullPage:true,scale:'css'});
  await test.info().attach('browser-console-review',{body:JSON.stringify({exceptions,consoleErrors,speculativeRscRequests},null,2),contentType:'application/json'});
  expect(exceptions).toEqual([]);
  expect(speculativeRscRequests).toEqual([]);
});

test('public selection stays visible through auth and returning Home',async({page})=>{
  await signedOutJourney(page);await page.goto('/');
  await page.getByRole('button',{name:'Year 3',exact:true}).click();
  await page.getByRole('button',{name:'Semester 6',exact:true}).click();
  await page.getByRole('link',{name:'Log in',exact:true}).click();
  await expect(page.locator('.auth-destination-note')).toContainText('Semester 6');
  await page.getByRole('link',{name:'Create an account',exact:true}).click();
  await expect(page.locator('.auth-destination-note')).toContainText('Semester 6');
  await page.getByRole('link',{name:'Back to home',exact:true}).click();
  await expect(page.getByRole('button',{name:'Semester 6',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.global-progress')).toHaveAttribute('data-active','false');
  const menu=page.getByRole('button',{name:'Toggle navigation',exact:true});
  if(await menu.isVisible())await menu.click();
  await page.getByRole('link',{name:'How it works',exact:true}).first().click();
  await expect(page).toHaveURL(/#how-it-works$/);
  await expect(page.locator('.global-progress')).toHaveAttribute('data-active','false');
});

// A long restored landing page at iPhone's 3x device scale exceeds WebKit's
// 32767px bitmap limit. Capture CSS pixels while checking real layout dimensions.
for(const theme of ['dark','light'])test(`home and login have readable hierarchy in ${theme}`,async({page})=>{
  await signedOutJourney(page);await page.addInitScript(theme=>localStorage.setItem('mdp-theme',theme),theme);
  await page.goto('/');await expect(page.getByRole('link',{name:'Create account',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const layout=await page.evaluate(()=>({
    width:document.documentElement.scrollWidth,
    height:document.documentElement.scrollHeight,
    viewportWidth:innerWidth,
    deviceScale:devicePixelRatio,
  }));
  await test.info().attach('home-layout',{body:JSON.stringify(layout,null,2),contentType:'application/json'});
  // Keep a generous ceiling for the complete mobile marketing page so a
  // runaway image or spacing regression cannot hide behind CSS-scale capture.
  expect(layout.height).toBeLessThan(16000);
  await page.screenshot({path:test.info().outputPath(`home-${theme}.png`),fullPage:true,scale:'css',animations:'disabled'});
  await page.getByRole('link',{name:'Log in',exact:true}).click();
  await expect(page.getByLabel('Email address',{exact:true})).toBeEditable();
  await expect(page.locator('.auth-destination-note')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:test.info().outputPath(`login-${theme}.png`),fullPage:true,scale:'css',animations:'disabled'});
});

test('navigation feedback waits for the destination instead of a short timer',async({page})=>{
  await signedOutJourney(page);
  let release!:()=>void;
  const gate=new Promise<void>(resolve=>{release=resolve;});
  await page.route('**/register?**',async route=>{await gate;await route.continue();});
  await page.goto('/');
  const click=page.getByRole('link',{name:'Create account',exact:true}).click({noWaitAfter:true});
  try{
    await expect(page.locator('.global-progress')).toHaveAttribute('data-active','true');
    // Deliberately exceed the old 320ms auto-clear while the route is held.
    await page.waitForTimeout(450);
    await expect(page.locator('.global-progress')).toHaveAttribute('data-active','true');
  }finally{release();}
  await click;
  await expect(page.getByRole('heading',{name:'Build your study space'})).toBeVisible();
  await expect(page.locator('.global-progress')).toHaveAttribute('data-active','false');
});

test('Home keeps account and language controls separate at narrow and intermediate widths',async({page})=>{
  await signedOutJourney(page);
  await page.goto('/');
  await expect(page.getByRole('link',{name:'Create account',exact:true})).toBeVisible();
  for (const width of [320,360,768,1024,1361,1450]) {
    await page.setViewportSize({width,height:800});
    const collisions=await page.locator('.public-nav').evaluate(nav=>{
      const controls=Array.from(nav.querySelectorAll('a,button')).map(el=>el.getBoundingClientRect()).filter(r=>r.width);
      return controls.filter((r,i)=>r.left<0 || r.right>innerWidth+1 || controls.slice(i+1).some(b=>
        Math.min(r.right,b.right)-Math.max(r.left,b.left)>1 && Math.min(r.bottom,b.bottom)-Math.max(r.top,b.top)>1)).length;
    });
    expect(collisions,`header at ${width}px`).toBe(0);
  }
});

test('public light accents stay blue across semester selection and registration', async ({page}) => {
  await signedOutJourney(page);
  await page.addInitScript(() => localStorage.setItem('mdp-theme', 'light'));
  await page.goto('/');
  await expect(page.locator('.journey-segments button[aria-pressed=true]').first()).toHaveCSS('color', 'rgb(50, 73, 179)');
  await expect(page.locator('.why-grid article:nth-child(3) h3')).toHaveCSS('color', 'rgb(35, 50, 105)');
  await page.goto('/register?semester=3');
  await expect(page.locator('.auth-destination-note')).toHaveCSS('color', 'rgb(64, 84, 200)');
  await expect(page.locator('.journey-stepper [aria-current=step] span')).toHaveCSS('background-color', 'rgb(64, 84, 200)');
});

test('a tap made before the page is ready still counts',async({page})=>{
  await signedOutJourney(page);
  let release!:()=>void;const bundle=new Promise<void>(resolve=>{release=resolve;});
  await page.route(/\/_next\/static\/.*\.js/,async route=>{await bundle;await route.continue();});
  await page.goto('/',{waitUntil:'commit'});
  // WebKit keeps the streamed page hidden until its code arrives, so press the button itself.
  const year=page.locator('.journey-segments button').nth(2);
  await year.evaluate((button:HTMLButtonElement)=>button.click());
  await expect(year).toHaveAttribute('aria-pressed','false');
  release();
  await expect(year).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('button',{name:'Semester 6',exact:true})).toBeVisible();
});

for(const theme of ['light','dark'])test(`the saved ${theme} theme is there before the page's code loads`,async({page})=>{
  await page.addInitScript(theme=>localStorage.setItem('mdp-theme',theme),theme);
  await page.route(/\/_next\/static\/.*\.js/,route=>route.abort());
  await page.goto('/',{waitUntil:'commit'});
  await expect(page.locator('.public-hero')).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme',theme);
});

test('text typed before the login page is ready is kept',async({page})=>{
  await signedOutJourney(page);
  let release!:()=>void;const bundle=new Promise<void>(resolve=>{release=resolve;});
  await page.route(/\/_next\/static\/.*\.js/,async route=>{await bundle;await route.continue();});
  await page.goto('/login',{waitUntil:'commit'});
  const email=page.locator('.login-form input[type=email]');const remember=page.locator('.login-form input[type=checkbox]');
  await email.evaluate((field:HTMLInputElement)=>{field.value='learner@example.test';field.dispatchEvent(new Event('input',{bubbles:true}));});
  await remember.evaluate((box:HTMLInputElement)=>box.click());
  release();
  await page.getByLabel('Password',{exact:true}).fill('TestPassword123');
  await expect(page.locator('.login-form button[type=submit]')).toBeEnabled();
  await expect(email).toHaveValue('learner@example.test');
  await expect(remember).not.toBeChecked();
  const sent=page.waitForRequest(request=>request.url().endsWith('/auth/login')&&request.method()==='POST');
  await page.getByRole('button',{name:'Log in',exact:true}).click();
  expect((await sent).postDataJSON()).toMatchObject({email:'learner@example.test',password:'TestPassword123'});
});

for(const [width,height] of [[390,844],[768,1024],[820,1180],[1180,820]])test(`login fits a ${width}px wide screen`,async({page})=>{
  await signedOutJourney(page);await page.setViewportSize({width,height});await page.goto('/login');
  await expect(page.locator('.auth-proof-strip')).toBeVisible();
  const outside=await page.locator('.auth-proof-strip, .auth-proof-strip *, .login-card').evaluateAll(all=>all.filter(e=>{
    const strip=(e.closest('.auth-proof-strip')??e).getBoundingClientRect();const box=e.getBoundingClientRect();
    return box.right>Math.min(innerWidth,strip.right)+1||box.left<Math.max(0,strip.left)-1;}).length);
  expect(outside).toBe(0);
});
