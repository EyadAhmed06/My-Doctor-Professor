import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../src/modules/auth/strategies/jwt.strategy';
import {
  LectureAiError,
  LectureAiService,
} from '../src/modules/lecture-helper/lecture-ai.service';
import { LectureHelperAccess } from '../src/modules/lecture-helper/lecture-helper.dto';
import { LectureHelperService } from '../src/modules/lecture-helper/lecture-helper.service';
import type { PdfTextExtractionService } from '../src/modules/questions/pdf-text-extraction.service';
import { UserRole } from '../src/modules/users/entities/user.entity';

// Real PostgreSQL: the CI DB job applies the migration ledger before this suite.
describe('Lecture helper', () => {
  let db: DataSource, helper: LectureHelperService;
  let student: AuthenticatedUser,
    other: AuthenticatedUser,
    admin: AuthenticatedUser;
  const ids: string[] = [];
  const makeNotes = jest.fn();
  const answer = jest.fn();
  const extract = jest.fn();
  const notes = {
    sections: [
      {
        title: 'Treatment',
        points: [{ text: 'Loops', slides: [1], check: false }],
        words: [1],
      },
    ],
    cards: [{ front: 'Q', back: 'A', slides: [1], check: false }],
    unused_slides: [],
    picture_slides: [2],
  };
  const file = () => ({
    originalname: 'Heart_failure.pdf',
    mimetype: 'application/pdf',
    buffer: Buffer.from('%PDF-1.7 test'),
    size: 13,
  });
  const open = (
    access = LectureHelperAccess.STUDENTS,
    budget = 5,
    daily_lectures = 3,
  ) =>
    helper.saveSettings({
      access,
      daily_lectures,
      monthly_budget_usd: Number((before.spent_usd + budget).toFixed(2)),
    });
  const add = async (actor = student) => {
    const { id } = await helper.create(
      actor,
      { words: '[12:05] This comes in the exam' },
      file(),
    );
    await helper.idle();
    return id;
  };
  // Other rows may exist in a shared database, so count from where a test starts.
  let before = { spent_usd: 0, lectures: 0, questions: 0 };
  const spent = async () => {
    const { month } = await helper.adminSettings();
    return {
      spent_usd: month.spent_usd - before.spent_usd,
      lectures: month.lectures - before.lectures,
      questions: month.questions - before.questions,
    };
  };

  beforeAll(async () => {
    db = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_NAME || 'my_doctor_professor',
    });
    await db.initialize();
    helper = new LectureHelperService(
      db,
      { extract } as unknown as PdfTextExtractionService,
      {
        isConfigured: () => true,
        makeNotes,
        answer,
      } as unknown as LectureAiService,
    );
    async function actor(role: UserRole): Promise<AuthenticatedUser> {
      const id = randomUUID();
      ids.push(id);
      await db.query(
        `INSERT INTO users(id,full_name,email,password_hash,phone_number,role,status,email_verified,forensic_code) VALUES($1,$2,$3,'test-only',$4,$5,'ACTIVE',true,$6)`,
        [
          id,
          `Helper ${role}`,
          `${id}@example.test`,
          `+${Date.now()}${ids.length}`,
          role,
          randomBytes(3).toString('hex'),
        ],
      );
      return {
        userId: id,
        sessionId: randomUUID(),
        email: `${id}@example.test`,
        role,
      };
    }
    student = await actor(UserRole.STUDENT);
    other = await actor(UserRole.STUDENT);
    admin = await actor(UserRole.SYSTEM_ADMIN);
  });
  beforeEach(async () => {
    await db.query(
      'DELETE FROM lecture_helper_usage WHERE user_id=ANY($1::uuid[])',
      [ids],
    );
    await db.query(
      'DELETE FROM lecture_helper_lectures WHERE owner_id=ANY($1::uuid[])',
      [ids],
    );
    before = (await helper.adminSettings()).month;
    await open();
    makeNotes.mockReset().mockResolvedValue({ value: notes, cost: 0.01 });
    answer.mockReset().mockResolvedValue({
      value: { found: true, text: 'Yes', slides: [1], words: [], check: false },
      cost: 0.002,
    });
    extract.mockReset().mockResolvedValue({
      pages: [
        { page: 1, text: 'Loop diuretics relieve congestion. '.repeat(10) },
        { page: 2, text: '' },
      ],
    });
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query(
        'DELETE FROM lecture_helper_usage WHERE user_id=ANY($1::uuid[])',
        [ids],
      );
      await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
      before = { ...before, spent_usd: 0 };
      await open(LectureHelperAccess.ADMIN);
      await db.destroy();
    }
  });

  it('makes a private lecture that only its owner can open, ask or delete', async () => {
    const id = await add();
    const lecture = await helper.get(student, id);
    expect(lecture).toMatchObject({
      title: 'Heart failure',
      status: 'READY',
      notes,
      words: [{ id: 1, time: '12:05', text: 'This comes in the exam' }],
    });
    await helper.ask(student, id, 'What helps?');
    await helper.ask(student, id, 'Why?');
    expect(answer.mock.calls[1][2]).toMatchObject([
      { question: 'What helps?' },
    ]);
    expect((await helper.get(student, id)).questions).toHaveLength(2);
    expect(await spent()).toMatchObject({ lectures: 1, questions: 2 });
    expect((await spent()).spent_usd).toBeCloseTo(0.014);

    for (const stranger of [other, admin]) {
      expect((await helper.list(stranger)).data).toEqual([]);
      await expect(helper.get(stranger, id)).rejects.toThrow('not found');
      await expect(helper.ask(stranger, id, 'Hi?')).rejects.toThrow(
        'not found',
      );
      await expect(helper.remove(stranger, id)).rejects.toThrow('not found');
      await expect(helper.retry(stranger, id)).rejects.toThrow('not found');
    }
    // A refused request must not cost anything either.
    expect((await spent()).lectures).toBe(1);
    await helper.remove(student, id);
    expect((await helper.list(student)).data).toEqual([]);
  });

  it('opens step by step: administrators, then staff, then students', async () => {
    await open(LectureHelperAccess.ADMIN);
    expect(await helper.access(student)).toEqual({ enabled: false });
    expect(await helper.access(admin)).toEqual({ enabled: true });
    await expect(helper.list(student)).rejects.toThrow('not open');
    await expect(helper.create(student, {}, file())).rejects.toThrow(
      'not open',
    );
    await open(LectureHelperAccess.OFF);
    expect(await helper.access(admin)).toEqual({ enabled: false });
  });

  it('holds the daily share even for uploads sent together, and after deleting', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => helper.create(student, {}, file())),
    );
    await helper.idle();
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      3,
    );
    const { data } = await helper.list(student);
    await helper.remove(student, (data[0] as { id: string }).id);
    await expect(helper.create(student, {}, file())).rejects.toThrow(
      '3 lectures a day',
    );
    expect((await helper.list(student)).left_today).toBe(0);
  });

  it('never goes over the monthly budget', async () => {
    await open(LectureHelperAccess.STUDENTS, 0.12);
    const results = await Promise.allSettled([
      helper.create(student, {}, file()),
      helper.create(other, {}, file()),
    ]);
    await helper.idle();
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    await open(LectureHelperAccess.STUDENTS, 0.01);
    await expect(helper.create(other, {}, file())).rejects.toThrow(
      'limit for this month',
    );
  });

  it('gives the day back after a failure, and keeps the price if there was one', async () => {
    makeNotes.mockRejectedValueOnce(
      new LectureAiError('AI_INVALID', 0.03, 'bad'),
    );
    const id = await add();
    expect(await helper.get(student, id)).toMatchObject({
      status: 'FAILED',
      failure: 'AI_INVALID',
      can_retry: true,
    });
    expect((await helper.list(student)).left_today).toBe(3);
    expect((await spent()).spent_usd).toBeCloseTo(0.03);
    await helper.retry(student, id);
    await helper.idle();
    expect(extract).toHaveBeenCalledTimes(1);
    expect((await helper.get(student, id)).status).toBe('READY');
    await expect(helper.retry(student, id)).rejects.toThrow(
      'cannot be tried again',
    );
  });

  it('explains files it cannot use without calling the AI', async () => {
    await expect(
      helper.create(
        student,
        {},
        { ...file(), buffer: Buffer.from('MZ not a pdf') },
      ),
    ).rejects.toThrow('PDF');
    extract.mockResolvedValueOnce({ pages: [{ page: 1, text: 'Hi' }] });
    const id = await add();
    expect(await helper.get(student, id)).toMatchObject({
      failure: 'NO_TEXT',
      can_retry: false,
    });
    expect(makeNotes).not.toHaveBeenCalled();
    expect((await spent()).spent_usd).toBeCloseTo(0);
  });

  it('closes work that a restart interrupted', async () => {
    const [{ id }] = await db.query<{ id: string }[]>(
      `INSERT INTO lecture_helper_lectures(owner_id,title) VALUES($1,'Cut off') RETURNING id`,
      [student.userId],
    );
    await helper.onModuleInit();
    expect(await helper.get(student, id)).toMatchObject({
      status: 'FAILED',
      failure: 'RESTARTED',
      can_retry: false,
    });
  });
});
