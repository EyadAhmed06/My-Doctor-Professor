import { expect, test } from '@playwright/test';

test('third-device approval requires a selected replacement and sends only that ID', async ({ page }) => {
  const admin = {id:'admin-1',email:'admin@example.test',full_name:'Administrator',role:'SYSTEM_ADMIN',status:'ACTIVE',emailVerified:true};
  const student = {id:'student-1',email:'student@example.test',full_name:'Two Device Student',phone_number:'+201000000099',role:'STUDENT',status:'ACTIVE',email_verified:true,current_semester:3,has_pending_device_request:true,created_at:'2026-09-01'};
  let approval: unknown;
  let legacyCalls = 0;
  await page.addInitScript(() => { localStorage.setItem('mdp-locale','en'); localStorage.removeItem('mdp_logged_out_at'); });
  await page.route('**/api/v1/**', async route => {
    const req = route.request();
    const endpoint = new URL(req.url()).pathname.split('/api/v1')[1];
    const respond = (body: unknown) => route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    if(endpoint==='/auth/refresh') return respond({access_token:'test-token',user:admin});
    if(endpoint==='/auth/me') return respond(admin);
    if(endpoint==='/admin/insights/students/student-1') return respond({ last_studied_at: null, answered: 0, correct: 0, favourite_course: null, paid_at: null, devices: 2, max_devices: 2, access: [] });
    if(endpoint==='/admin/users') return respond({data:[student],page:1,limit:20,total:1,total_pages:1});
    if(endpoint.endsWith('/device-access')) return respond({max_active_devices:2,devices:[
      {id:'11111111-1111-4111-8111-111111111111',client_device_id:'laptop',device_label:'Personal laptop',status:'ACTIVE',created_at:'2026-09-01'},
      {id:'22222222-2222-4222-8222-222222222222',client_device_id:'phone',device_label:'Personal phone',status:'ACTIVE',created_at:'2026-09-01'},
    ],requests: approval ? [] : [{id:'request-1',client_device_id:'tablet',device_label:'New tablet',status:'PENDING',requested_at:'2026-12-01'}]});
    if(endpoint.endsWith('/approve-second')) legacyCalls++;
    if(endpoint.endsWith('/approve')) approval=req.postDataJSON();
    if(endpoint==='/notifications/unread/count') return respond({count:0});
    return respond({data:[]});
  });
  await page.goto('/admin/users');
  await page.getByRole('button',{name:/Two Device Student.*Device request/}).click();
  await page.getByRole('button',{name:'Review request'}).click();
  await expect(page.getByText('Two devices included')).toBeVisible();
  await expect(page.getByRole('button',{name:'Approve as second device'})).toHaveCount(0);
  const approve=page.getByRole('button',{name:'Approve & replace device',exact:true});
  await expect(approve).toBeDisabled();
  await page.getByRole('combobox',{name:'Device to replace for New tablet'}).selectOption('22222222-2222-4222-8222-222222222222');
  await approve.click();
  const dialog=page.getByRole('alertdialog',{name:'Replace selected device?'});
  await expect(dialog).toContainText('Personal phone');
  await expect(dialog).toContainText('other trusted device keeps access');
  await dialog.getByRole('button',{name:'Approve & replace',exact:true}).click();
  await expect.poll(()=>approval).toEqual({replace_device_id:'22222222-2222-4222-8222-222222222222'});
  expect(legacyCalls).toBe(0);
  await expect(page.getByText('No pending device change request.')).toBeVisible();
});
