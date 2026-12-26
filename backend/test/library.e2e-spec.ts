import { randomBytes, randomUUID } from 'crypto';
import { DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../src/modules/auth/strategies/jwt.strategy';
import { LibraryService } from '../src/modules/library/library.service';
import type { YoutubeService } from '../src/modules/library/youtube.service';
import { UserRole } from '../src/modules/users/entities/user.entity';

// Real PostgreSQL: the CI DB job applies the migration ledger before this suite.
describe('MyDoctor Library', () => {
  let db: DataSource, library: LibraryService;
  let student: AuthenticatedUser,
    teacher: AuthenticatedUser,
    stranger: AuthenticatedUser,
    admin: AuthenticatedUser;
  let course: string, week: string, lecture: string, draft: string;
  const users: string[] = [];
  const look = jest.fn();
  const link = (id = 'abcDEF_12-3') => ({ url: `https://youtu.be/${id}` });

  const person = async (role: UserRole) => {
    const id = randomUUID();
    users.push(id);
    await db.query(
      `INSERT INTO users(id,full_name,email,password_hash,phone_number,role,status,email_verified,forensic_code)
       VALUES($1,'Library Test',$2,'x',$3,$4,'ACTIVE',true,$5)`,
      [
        id,
        `${id}@example.test`,
        `+${id.replace(/\D/g, '').slice(0, 14)}`,
        role,
        randomBytes(3).toString('hex'),
      ],
    );
    if (role === UserRole.INSTRUCTOR)
      await db.query(`INSERT INTO instructors(user_id) VALUES($1)`, [id]);
    return { userId: id, role } as AuthenticatedUser;
  };
  const insert = async (sql: string, values: unknown[]) =>
    (await db.query<{ id: string }[]>(`${sql} RETURNING id`, values))[0].id;
  const seen = async (actor: AuthenticatedUser) =>
    (await library.list(actor)).courses
      .filter((item) => item.id === course)
      .flatMap((item) => item.lectures.map((row) => row.id));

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
    library = new LibraryService(db, { look } as unknown as YoutubeService);
    student = await person(UserRole.STUDENT);
    teacher = await person(UserRole.INSTRUCTOR);
    stranger = await person(UserRole.INSTRUCTOR);
    admin = await person(UserRole.SYSTEM_ADMIN);
    const code = randomBytes(5).toString('hex');
    const semester = await insert(
      `INSERT INTO semesters(semester_number) VALUES (1)
       ON CONFLICT(semester_number) DO UPDATE SET semester_number=1`,
      [],
    );
    course = await insert(
      `INSERT INTO courses(semester_id,course_code,course_name,slug) VALUES($1,$2,'Library test',$3)`,
      [semester, code, `library-${code}`],
    );
    week = await insert(
      `INSERT INTO weeks(course_id,week_number) VALUES($1,1)`,
      [course],
    );
    const add = (number: number, published: boolean) =>
      insert(
        `INSERT INTO lectures(week_id,lecture_number,title,is_published) VALUES($1,$2,$3,$4)`,
        [week, number, `Lecture ${number}`, published],
      );
    lecture = await add(1, true);
    draft = await add(2, false);
    await db.query(
      `INSERT INTO course_instructors(course_id,instructor_id) VALUES($1,$2)`,
      [course, teacher.userId],
    );
  });
  beforeEach(async () => {
    look.mockReset().mockResolvedValue({
      status: 'OK',
      title: 'Heart failure explained',
      channel: 'Dr A',
    });
    await db.query(
      `DELETE FROM library_videos WHERE lecture_id = ANY($1::uuid[])`,
      [[lecture, draft]],
    );
  });
  afterAll(async () => {
    await db.query(`DELETE FROM courses WHERE id=$1`, [course]);
    await db.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [users]);
    await db.destroy();
  });

  it('shows a student without any bundle the lectures that have videos', async () => {
    expect(await seen(student)).toEqual([]);
    expect(await seen(teacher)).toEqual([lecture, draft]);
    await library.add(teacher, lecture, link());
    await library.add(admin, draft, link());
    expect(await seen(student)).toEqual([lecture]);
    expect(await library.access(student)).toEqual({ enabled: true });
    expect(await library.lecture(student, lecture)).toMatchObject({
      can_edit: false,
      course_name: 'Library test',
      videos: [
        {
          youtube_id: 'abcDEF_12-3',
          title: 'Heart failure explained',
          channel: 'Dr A',
        },
      ],
    });
    await expect(library.lecture(student, draft)).rejects.toThrow('not found');
  });

  it('hides what the site has locked or archived', async () => {
    await library.add(teacher, lecture, link());
    await db.query(`UPDATE weeks SET is_locked=true WHERE id=$1`, [week]);
    expect(await seen(student)).toEqual([]);
    await expect(library.lecture(student, lecture)).rejects.toThrow(
      'not found',
    );
    await db.query(
      `UPDATE weeks SET is_locked=false, archived_at=now() WHERE id=$1`,
      [week],
    );
    expect(await seen(student)).toEqual([]);
    await db.query(`UPDATE weeks SET archived_at=NULL WHERE id=$1`, [week]);
    expect(await seen(student)).toEqual([lecture]);
  });

  it('lets only the people of this course change it', async () => {
    const { id } = await library.add(teacher, lecture, link());
    for (const actor of [student, stranger]) {
      await expect(library.add(actor, lecture, link())).rejects.toThrow(
        'not assigned',
      );
      await expect(library.remove(actor, id)).rejects.toThrow('not assigned');
    }
    expect(await seen(stranger)).toEqual([]);
    await library.remove(teacher, id);
    await expect(library.remove(teacher, id)).rejects.toThrow('not found');
  });

  it('explains links it cannot use', async () => {
    await expect(
      library.add(teacher, lecture, { url: 'https://example.test/x' }),
    ).rejects.toThrow('one YouTube video');
    expect(look).not.toHaveBeenCalled();
    look.mockResolvedValue({ status: 'NOT_ALLOWED' });
    await expect(library.add(teacher, lecture, link())).rejects.toThrow(
      'private',
    );
    look.mockResolvedValue({ status: 'MISSING' });
    await expect(library.add(teacher, lecture, link())).rejects.toThrow(
      'not found on YouTube',
    );
    look.mockResolvedValue({ status: 'NO_ANSWER' });
    await expect(library.add(teacher, lecture, link())).rejects.toThrow(
      'Write the title',
    );
    await expect(
      library.add(teacher, lecture, { ...link(), title: 'My title' }),
    ).resolves.toMatchObject({ title: 'My title', channel: null });
  });

  it('keeps one copy of a video even when it is added twice at once', async () => {
    const results = await Promise.allSettled([
      library.add(teacher, lecture, link()),
      library.add(admin, lecture, link()),
    ]);
    expect(results.filter((item) => item.status === 'fulfilled')).toHaveLength(
      1,
    );
    expect((await library.lecture(admin, lecture)).videos).toHaveLength(1);
  });
});
