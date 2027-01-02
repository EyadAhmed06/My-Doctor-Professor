import { generateKeyPairSync, randomUUID, sign } from 'crypto';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { VisitsService } from '../src/modules/visits/visits.service';
import { EXPLANATION_COMPLETE_SQL } from '../src/modules/questions/explanation-complete.sql';

const expectStatuses = (
  responses: Array<{ status: number; body: unknown }>,
  expected: number[],
): void => {
  const actual = responses.map((response) => response.status).sort((a, b) => a - b);
  const sortedExpected = [...expected].sort((a, b) => a - b);
  if (actual.join(',') !== sortedExpected.join(',')) {
    throw new Error(
      `Unexpected HTTP results: ${JSON.stringify(
        responses.map((response) => ({ status: response.status, body: response.body })),
      )}`,
    );
  }
};

function signedTestDevice() {
  const {privateKey, publicKey} = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = publicKey.export({format:'jwk'}) as {kty:string;crv:string;x:string;y:string};
  const deviceId = randomUUID();
  const message = Buffer.from(['MDP_DEVICE_BINDING_V1',deviceId,jwk.kty,jwk.crv,jwk.x,jwk.y].join('\n'));
  const signature = sign('sha256', message, {key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url');
  return { fields: {device_id:deviceId,device_public_key_jwk:jwk,device_registration_signature:signature}, signChallenge: (challenge:string) => sign('sha256',Buffer.from(challenge,'base64url'),{key:privateKey,dsaEncoding:'ieee-p1363'}).toString('base64url') };
}

describe('Backend integration', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let bootstrappedInstructorEmail: string;

  beforeAll(async () => {
    process.env.ALLOW_ACCOUNT_BOOTSTRAP = 'true';
    process.env.ACCOUNT_BOOTSTRAP_TOKEN = 'integration-bootstrap-token-32-characters';
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }));
    await app.init();
    dataSource = app.get(DataSource);
  });

  afterAll(async () => {
    await app.close();
  });

  it('published MCQ integrity accepts both four and five choices at the database layer', async () => {
    const rows = await dataSource.query(
      "SELECT pg_get_functiondef('assert_published_test_mcq_shape(uuid)'::regprocedure) AS definition",
    ) as Array<{ definition: string }>;
    expect(rows).toHaveLength(1);
    expect(rows[0].definition).toMatch(/NOT IN\s*\(4,\s*5\)/i);
    expect(rows[0].definition).toMatch(/is_correct\s*=\s*true/i);
  });

  it('finds a question when its own or any single option explanation is missing or blank', async () => {
    const blanks = [null, '', '   ', '\n', '\r\n', '\t', '\u00a0', '\u200b'];
    const full = ['a', 'b', 'c', 'd', 'line one\nline two'];
    const cases: Array<{ type: string; text: string | null; options: Array<string | null>; complete: boolean }> = [
      { type: 'MCQ', text: 'why', options: full, complete: true },
      { type: 'MCQ', text: 'why', options: full.slice(0, 4), complete: true },
      { type: 'MCQ', text: 'why', options: [], complete: false },
      { type: 'ESSAY', text: 'why', options: [], complete: true },
      { type: 'ESSAY', text: null, options: [], complete: false },
      ...blanks.flatMap((blank) => [
        { type: 'MCQ', text: blank, options: full, complete: false },
        ...full.map((_, index) => ({ type: 'MCQ', text: 'why', options: full.map((value, i) => (i === index ? blank : value)), complete: false })),
      ]),
    ];
    // The names stand in for the real tables, so the same condition runs without stored data.
    const rows = await dataSource.query(`
      WITH question AS (
        SELECT (item.position - 1)::int AS id, item.value->>'type' AS question_type, item.value->>'text' AS explanation, item.value->'options' AS options
        FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS item(value, position)
      ), mcq_options AS (
        SELECT question.id AS question_id, choice.value AS explanation
        FROM question CROSS JOIN LATERAL jsonb_array_elements_text(question.options) AS choice(value)
      )
      SELECT id, ${EXPLANATION_COMPLETE_SQL} AS complete FROM question ORDER BY id`, [JSON.stringify(cases)]) as Array<{ complete: boolean }>;
    expect(rows.map((row) => row.complete)).toEqual(cases.map((item) => item.complete));
  });

  it('counts visitors without an account once each and keeps nothing else about them', async () => {
    const [first, second, older] = [randomUUID(), randomUUID(), randomUUID()];
    const visits = app.get(VisitsService);
    const before = await visits.counts();
    const visit = (body: object) => request(app.getHttpServer()).post('/api/v1/visits').send(body);
    await visit({ visitor_id: first }).expect(204);
    await visit({ visitor_id: first }).expect(204);
    await visit({ visitor_id: second }).expect(204);
    await visit({ visitor_id: 'not-an-id' }).expect(400);
    for (const days of [1, 8]) {
      await dataSource.query(
        "INSERT INTO site_visits(visitor_id,visited_on) VALUES ($1,(CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Cairo')::date - $2::int)", [older, days]);
    }
    const gained = async () => {
      const now = await visits.counts();
      return [now.today - before.today, now.last_7_days - before.last_7_days, now.previous_7_days - before.previous_7_days, now.total - before.total];
    };
    expect(await gained()).toEqual([2, 3, 1, 3]);
    await visit({ visitor_id: older, has_account: true }).expect(204);
    expect(await gained()).toEqual([2, 2, 0, 2]);
    const logged = await dataSource.query("SELECT id FROM audit_logs WHERE description LIKE '%/visits %'") as unknown[];
    expect(logged).toHaveLength(0);
    await dataSource.query('DELETE FROM site_visits WHERE visitor_id=ANY($1)', [[first, second]]);
  });

  it('reports liveness and database readiness', async () => {
    await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);
    const readiness = await request(app.getHttpServer())
      .get('/api/v1/health/ready')
      .expect(200);
    expect(readiness.body).toMatchObject({ status: 'ready', database: 'up' });
  });

  it('keeps signed-out support available without bypassing case or account authorization', async () => {
    const key = Buffer.from(randomUUID()+randomUUID()).subarray(0,32).toString('base64url');
    const created = await request(app.getHttpServer()).post('/api/v1/support/public')
      .set('X-Support-Key',key).send({client_id:randomUUID(),kind:'BUG',area:'HOME_AUTH',channel:'SUPPORT',category:'PASSWORD_RECOVERY',impact:'BLOCKED',title:'Password recovery is not working',description:'My reset code has not arrived after several attempts.',contact_name:'Locked out student',contact_email:'locked-out@example.test'})
      .expect(201);
    const id = created.body.id as string;
    expect(created.body.owner_id).toBeNull();
    expect(created.body).not.toHaveProperty('guest_key_hash');
    await request(app.getHttpServer()).get(`/api/v1/support/public/${id}`).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/support/public/${id}`).set('X-Support-Key','A'.repeat(43)).expect(404);
    await request(app.getHttpServer()).get(`/api/v1/feedback/${id}`).expect(401);
    await request(app.getHttpServer()).get(`/api/v1/support/public/${id}`).set('X-Support-Key',key).expect(200);
    await request(app.getHttpServer()).post(`/api/v1/support/public/${id}/messages`).set('X-Support-Key',key)
      .send({client_id:randomUUID(),body:'I still need help with account recovery.',status:'RESOLVED'}).expect(403);
    await request(app.getHttpServer()).delete(`/api/v1/support/public/${id}`).set('X-Support-Key',key).expect(204);
  });

  it('atomically bootstraps one verified account per role and permanently closes', async () => {
    const suffix = Date.now().toString();
    const body = {
      admin: {
        full_name: 'Bootstrap Admin', email: `admin-${suffix}@example.test`,
        password: 'StrongPassword123', phone_number: `+2010${suffix.slice(-8)}`,
        employee_number: `ADMIN-${suffix}`,
      },
      instructor: {
        full_name: 'Bootstrap Instructor', email: `instructor-${suffix}@example.test`,
        password: 'StrongPassword123', phone_number: `+2011${suffix.slice(-8)}`,
        specialization: 'Medicine',
      },
      student: {
        full_name: 'Bootstrap Student', email: `student-${suffix}@example.test`,
        password: 'StrongPassword123', phone_number: `+2012${suffix.slice(-8)}`,
        student_number: `BOOT-${suffix}`, current_semester: 1,
      },
    };
    bootstrappedInstructorEmail = body.instructor.email;
    const responses = await Promise.all([
      request(app.getHttpServer()).post('/api/v1/admin/bootstrap/accounts')
        .set('X-Bootstrap-Token', process.env.ACCOUNT_BOOTSTRAP_TOKEN!).send(body),
      request(app.getHttpServer()).post('/api/v1/admin/bootstrap/accounts')
        .set('X-Bootstrap-Token', process.env.ACCOUNT_BOOTSTRAP_TOKEN!).send(body),
    ]);
    expectStatuses(responses, [201, 409]);
    const created = responses.find((response) => response.status === 201)!;
    expect(created.body.accounts).toHaveLength(3);
    expect(created.body.accounts.every((account: { status:string;email_verified:boolean }) =>
      account.status === 'ACTIVE' && account.email_verified === true,
    )).toBe(true);
    await request(app.getHttpServer()).post('/api/v1/admin/bootstrap/accounts')
      .set('X-Bootstrap-Token', process.env.ACCOUNT_BOOTSTRAP_TOKEN!).send(body).expect(409);
  });

  it('instructor creates, lists, and deletes an unused draft bundle over real HTTP and PostgreSQL', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: bootstrappedInstructorEmail, password: 'StrongPassword123' })
      .expect(200);
    const authorization = `Bearer ${login.body.access_token as string}`;
    const suffix = Date.now().toString();
    const created = await request(app.getHttpServer())
      .post('/api/v1/bundles')
      .set('Authorization', authorization)
      .send({ title: 'Integration Test Bundle', slug: `e2e-bundle-${suffix}`, semester: 1, is_free: true })
      .expect(201);
    expect(created.body.title).toBe('Integration Test Bundle');
    const bundleId = created.body.id as string;
    const managed = await request(app.getHttpServer()).get('/api/v1/bundles/managed')
      .set('Authorization', authorization).expect(200);
    expect((managed.body as Array<{id:string}>).some(row => row.id === bundleId)).toBe(true);
    // An instructor must not gain access to student-only personal enrollments.
    await request(app.getHttpServer()).get('/api/v1/bundles/mine')
      .set('Authorization', authorization).expect(403);
    await request(app.getHttpServer()).delete(`/api/v1/bundles/${bundleId}`)
      .set('Authorization', authorization).expect(204);
    const deleted = await dataSource.query('SELECT id FROM bundles WHERE id=$1', [bundleId]) as unknown[];
    expect(deleted).toHaveLength(0);
  });

  it('links one course atomically and keeps both bundles current through publication', async () => {
    const api = request(app.getHttpServer());
    const login = await api.post('/api/v1/auth/login')
      .send({ email: bootstrappedInstructorEmail, password: 'StrongPassword123' }).expect(200);
    const auth = { Authorization: `Bearer ${login.body.access_token}` };
    const suffix = Date.now().toString();
    const [term] = await dataSource.query(
      'INSERT INTO semesters(semester_number) VALUES (1) ON CONFLICT(semester_number) DO UPDATE SET semester_number=1 RETURNING id',
    ) as {id:string}[];
    const ids: string[] = [];
    for (const name of ['first', 'second']) {
      const bundle = await api.post('/api/v1/bundles').set(auth)
        .send({title: name, slug: `${name}-${suffix}`, semester: 1, is_free: true}).expect(201);
      ids.push(bundle.body.id as string);
    }
    const directory = await api.get('/api/v1/bundles/managed').set(auth).expect(200);
    for (const id of ids) expect(directory.body).toContainEqual(expect.objectContaining({id, can_add_course:true}));
    const path = `/api/v1/academic/semesters/${term.id}/courses`;
    const course = { course_name:'Anatomy', course_code:`A${suffix}`, slug:`anatomy-${suffix}` };
    await api.post(path).set(auth).send({...course,bundle_ids:[ids[0],ids[0]]}).expect(400);
    await api.post(path).set(auth).send({...course,bundle_ids:[ids[0],randomUUID()]}).expect(403);
    const created = await api.post(path).set(auth).send({...course,bundle_ids:ids}).expect(201);
    const coursePath = `/api/v1/academic/courses/${created.body.id}`;
    await api.put(coursePath).set(auth).send({course_name:'Updated anatomy'}).expect(200);
    await api.post(coursePath+'/weeks').set(auth).send({week_number:1}).expect(201);
    await api.put(`/api/v1/bundles/${ids[0]}/status`).set(auth).send({status:'PUBLISHED'}).expect(200);
    await api.post(coursePath+'/weeks').set(auth).send({week_number:2}).expect(201);
    for (const id of ids) {
      const view = await api.get(`/api/v1/bundles/${id}/management`).set(auth).expect(200);
      const linked = view.body.courses.find((item:{id:string}) => item.id === created.body.id);
      expect(linked).toMatchObject({courseName:'Updated anatomy',linked:true});
      expect(linked.weeks).toHaveLength(2);
    }
    const links = await dataSource.query('SELECT week_id FROM bundle_weeks WHERE bundle_id=$1',[ids[0]]);
    expect(links).toHaveLength(2);
    for (const id of ids) await api.delete(`/api/v1/bundles/${id}`).set(auth).expect(204);
    await api.post(path).set(auth).send({...course,course_code:`B${suffix}`,slug:`other-${suffix}`}).expect(201);
  });

  it('serializes duplicate student signup', async () => {
    const suffix = Date.now().toString();
    const body = {
      full_name: 'Concurrency Student',
      email: `concurrency-${suffix}@example.test`,
      password: 'StrongPassword123',
      phone_number: `+2010${suffix.slice(-8)}`,
      role: 'STUDENT',
      current_semester: 1,
      ...signedTestDevice().fields,
    };
    const responses = await Promise.all([
      request(app.getHttpServer()).post('/api/v1/auth/signup').send(body),
      request(app.getHttpServer()).post('/api/v1/auth/signup').send(body),
    ]);
    expectStatuses(responses, [201, 201]);
    const rows = await dataSource.query('SELECT count(*)::int AS count FROM users WHERE email=$1', [body.email]) as Array<{count:number}>;
    expect(rows[0].count).toBe(1);
  });

  it('rotates a refresh token once and rejects concurrent reuse', async () => {
    const suffix = (Date.now() + 1).toString();
    const email = `refresh-${suffix}@example.test`;
    const password = 'StrongPassword123';
    const device = signedTestDevice();
    await request(app.getHttpServer()).post('/api/v1/auth/signup').send({
      full_name: 'Refresh Student',
      email,
      password,
      phone_number: `+2015${suffix.slice(-8)}`,
      role: 'STUDENT',
      current_semester: 1,
      ...device.fields,
    }).expect(201);

    await dataSource.query(
      "UPDATE users SET email_verified=TRUE,status='ACTIVE' WHERE email=$1",
      [email],
    );
    const challengeStart = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password, ...device.fields })
      .expect(428);
    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password, ...device.fields,
        device_challenge_id: challengeStart.body.challenge_id,
        device_signature: device.signChallenge(challengeStart.body.challenge as string),
      })
      .expect(200);

    const token = login.body.refresh_token as string;
    const responses = await Promise.all([
      request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refresh_token: token }),
      request(app.getHttpServer()).post('/api/v1/auth/refresh').send({ refresh_token: token }),
    ]);
    expectStatuses(responses, [200, 409]);
    const rotatedToken = responses.find((response) => response.status === 200)!
      .body.refresh_token as string;
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refresh_token: rotatedToken })
      .expect(200);
  });
});
