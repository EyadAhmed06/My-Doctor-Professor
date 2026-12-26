import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import type { UploadedResourceFile } from '../academic/resource-storage.service';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { PdfTextExtractionService } from '../questions/pdf-text-extraction.service';
import { UserRole } from '../users/entities/user.entity';
import { LectureAiError, LectureAiService } from './lecture-ai.service';
import {
  CreateLectureDto,
  LectureHelperAccess,
  LectureHelperSettingsDto,
} from './lecture-helper.dto';
import {
  splitDoctorWords,
  type DoctorWords,
  type LectureAnswer,
  type LectureNotes,
  type LecturePage,
} from './lecture-text';

type Actor = Pick<AuthenticatedUser, 'userId' | 'role'>;
type Settings = {
  access: LectureHelperAccess;
  daily_lectures: number;
  monthly_budget_usd: number;
};
type Lecture = {
  id: string;
  title: string;
  status: 'PROCESSING' | 'READY' | 'FAILED';
  failure: string | null;
  attempts: number;
  pages: LecturePage[] | null;
  words: DoctorWords[];
  notes: LectureNotes | null;
  created_at: Date;
};
type Job = {
  lecture: string;
  attempt: number;
  usage: string;
  file?: Buffer;
};

export const MAX_LECTURE_FILE = 30 * 1024 * 1024;
const MAX_SLIDE_CHARACTERS = 160_000;
const MAX_LECTURES = 40;
const MAX_ATTEMPTS = 3;
const DAILY_QUESTIONS = 30;
const MAX_WAITING = 8;
const RUNNING_AT_ONCE = 2;
/** Held against the monthly budget until the real price of a call is known. */
const RESERVE = { LECTURE: 0.08, ASK: 0.02 } as const;

/** One slot for budget decisions, so two requests cannot both take the rest. */
const BUDGET_LOCK = 2_460_000_001;
const START_OF_MONTH = `date_trunc('month', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo'`;
const START_OF_DAY = `date_trunc('day', now() AT TIME ZONE 'Africa/Cairo') AT TIME ZONE 'Africa/Cairo'`;

class LectureFailure extends Error {
  constructor(readonly reason: string) {
    super(reason);
  }
}
const limited = (message: string) =>
  new HttpException(message, HttpStatus.TOO_MANY_REQUESTS);

@Injectable()
export class LectureHelperService implements OnModuleInit {
  private readonly logger = new Logger(LectureHelperService.name);
  private readonly waiting: Job[] = [];
  private running = 0;

  constructor(
    private readonly db: DataSource,
    private readonly pdf: PdfTextExtractionService,
    private readonly ai: LectureAiService,
  ) {}

  /** Work lives in memory: whatever was running when the server stopped is over. */
  async onModuleInit() {
    await this.db.query(
      `UPDATE lecture_helper_lectures
       SET status='FAILED', failure='RESTARTED', updated_at=clock_timestamp()
       WHERE status='PROCESSING'`,
    );
  }

  private async settings(manager: EntityManager = this.db.manager) {
    const [row] = await manager.query<Settings[]>(
      `SELECT access, daily_lectures, monthly_budget_usd::float8 AS monthly_budget_usd
       FROM lecture_helper_settings`,
    );
    return row;
  }

  private allowed(access: LectureHelperAccess, role: UserRole) {
    if (!this.ai.isConfigured() || access === LectureHelperAccess.OFF)
      return false;
    if (role === UserRole.SYSTEM_ADMIN) return true;
    if (role === UserRole.INSTRUCTOR)
      return access !== LectureHelperAccess.ADMIN;
    return access === LectureHelperAccess.STUDENTS;
  }

  private async open(actor: Actor) {
    const settings = await this.settings();
    if (!this.allowed(settings.access, actor.role))
      throw new ForbiddenException('The lecture helper is not open yet');
    return settings;
  }

  async access(actor: Actor) {
    const settings = await this.settings();
    return { enabled: this.allowed(settings.access, actor.role) };
  }

  async adminSettings() {
    const [usage] = await this.db.query<
      { spent_usd: number; lectures: number; questions: number }[]
    >(
      `SELECT COALESCE(sum(cost_usd),0)::float8 AS spent_usd,
              (count(*) FILTER (WHERE kind='LECTURE'))::int AS lectures,
              (count(*) FILTER (WHERE kind='ASK'))::int AS questions
       FROM lecture_helper_usage WHERE created_at >= ${START_OF_MONTH}`,
    );
    return {
      ...(await this.settings()),
      configured: this.ai.isConfigured(),
      month: usage,
    };
  }

  async saveSettings(dto: LectureHelperSettingsDto) {
    await this.db.query(
      `UPDATE lecture_helper_settings
       SET access=$1, daily_lectures=$2, monthly_budget_usd=$3, updated_at=clock_timestamp()`,
      [dto.access, dto.daily_lectures, dto.monthly_budget_usd],
    );
    return this.adminSettings();
  }

  async list(actor: Actor) {
    const settings = await this.open(actor);
    const data = await this.db.query<unknown[]>(
      `SELECT id, title, status, failure, created_at,
              jsonb_array_length(COALESCE(pages,'[]'::jsonb)) AS slide_count,
              jsonb_array_length(COALESCE(notes->'cards','[]'::jsonb)) AS card_count
       FROM lecture_helper_lectures WHERE owner_id=$1
       ORDER BY created_at DESC, id`,
      [actor.userId],
    );
    const used = await this.usedToday(this.db.manager, actor.userId, 'LECTURE');
    return {
      data,
      daily_limit: settings.daily_lectures,
      left_today: Math.max(0, settings.daily_lectures - used),
    };
  }

  async get(actor: Actor, id: string) {
    await this.open(actor);
    const lecture = await this.find(actor, id);
    const questions = await this.db.query<unknown[]>(
      `SELECT id, question, answer, created_at FROM lecture_helper_questions
       WHERE lecture_id=$1 ORDER BY created_at, id`,
      [id],
    );
    return {
      ...lecture,
      can_retry: this.canRetry(lecture),
      questions,
    };
  }

  async create(
    actor: Actor,
    dto: CreateLectureDto,
    file: UploadedResourceFile | undefined,
  ) {
    const settings = await this.open(actor);
    if (
      !file?.buffer?.length ||
      file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-'
    )
      throw new BadRequestException('Choose the lecture as a PDF file');
    this.assertRoom();
    const title =
      dto.title ||
      file.originalname
        .replace(/\.pdf$/i, '')
        .replace(/[\p{Cc}_]+/gu, ' ')
        .trim()
        .slice(0, 200) ||
      'My lecture';
    const created = await this.db.transaction(async (manager) => {
      const usage = await this.reserve(manager, actor, 'LECTURE', settings);
      const [{ total }] = await manager.query<{ total: number }[]>(
        `SELECT count(*)::int AS total FROM lecture_helper_lectures WHERE owner_id=$1`,
        [actor.userId],
      );
      if (total >= MAX_LECTURES)
        throw limited(
          `You can keep ${MAX_LECTURES} lectures. Delete one you no longer need.`,
        );
      const [row] = await manager.query<{ id: string }[]>(
        `INSERT INTO lecture_helper_lectures(owner_id,title,words)
         VALUES($1,$2,$3::jsonb) RETURNING id`,
        [actor.userId, title, JSON.stringify(splitDoctorWords(dto.words))],
      );
      return { id: row.id, usage };
    });
    this.enqueue({
      lecture: created.id,
      attempt: 1,
      usage: created.usage,
      file: file.buffer,
    });
    return { id: created.id };
  }

  async retry(actor: Actor, id: string) {
    const settings = await this.open(actor);
    this.assertRoom();
    const job = await this.db.transaction(async (manager) => {
      const usage = await this.reserve(manager, actor, 'LECTURE', settings);
      const lecture = await this.find(actor, id, manager, true);
      if (!this.canRetry(lecture))
        throw new BadRequestException(
          'This lecture cannot be tried again. Upload it once more.',
        );
      await manager.query(
        `UPDATE lecture_helper_lectures
         SET status='PROCESSING', failure=NULL, attempts=attempts+1, updated_at=clock_timestamp()
         WHERE id=$1`,
        [id],
      );
      return { lecture: id, attempt: lecture.attempts + 1, usage };
    });
    this.enqueue(job);
    return { id };
  }

  async remove(actor: Actor, id: string) {
    await this.open(actor);
    await this.find(actor, id);
    await this.db.query(
      `DELETE FROM lecture_helper_lectures WHERE id=$1 AND owner_id=$2`,
      [id, actor.userId],
    );
  }

  async ask(actor: Actor, id: string, question: string) {
    const settings = await this.open(actor);
    const lecture = await this.find(actor, id);
    if (lecture.status !== 'READY' || !lecture.pages)
      throw new BadRequestException('This lecture is not ready yet');
    const history = await this.db.query<
      { question: string; answer: LectureAnswer }[]
    >(
      `SELECT question, answer FROM (
         SELECT question, answer, created_at FROM lecture_helper_questions
         WHERE lecture_id=$1 ORDER BY created_at DESC LIMIT 3
       ) recent ORDER BY created_at`,
      [id],
    );
    const usage = await this.db.transaction((manager) =>
      this.reserve(manager, actor, 'ASK', settings),
    );
    let answer: LectureAnswer;
    try {
      const result = await this.ai.answer(
        { title: lecture.title, pages: lecture.pages, words: lecture.words },
        question,
        history,
      );
      await this.settle(usage, result.cost, true);
      answer = result.value;
    } catch (error) {
      await this.settle(
        usage,
        error instanceof LectureAiError ? error.cost : null,
        false,
      );
      this.logger.warn(`Lecture question failed: ${this.describe(error)}`);
      throw new ServiceUnavailableException(
        'The helper could not answer right now. Try again in a minute.',
      );
    }
    const rows = await this.db.query<unknown[]>(
      `INSERT INTO lecture_helper_questions(lecture_id,question,answer)
       SELECT id,$2,$3::jsonb FROM lecture_helper_lectures WHERE id=$1
       RETURNING id, question, answer, created_at`,
      [id, question, JSON.stringify(answer)],
    );
    if (!rows[0]) throw new NotFoundException('Lecture not found');
    return rows[0];
  }

  /** Resolves once nothing is waiting or running. */
  async idle() {
    while (this.running || this.waiting.length)
      await new Promise((resolve) => setTimeout(resolve, 10));
  }

  private canRetry(lecture: Lecture) {
    return (
      lecture.status === 'FAILED' &&
      Boolean(lecture.pages) &&
      lecture.attempts < MAX_ATTEMPTS
    );
  }

  private async find(
    actor: Actor,
    id: string,
    manager: EntityManager = this.db.manager,
    lock = false,
  ) {
    const rows = await manager.query<Lecture[]>(
      `SELECT id, title, status, failure, attempts, pages, words, notes, created_at
       FROM lecture_helper_lectures WHERE id=$1 AND owner_id=$2 ${lock ? 'FOR UPDATE' : ''}`,
      [id, actor.userId],
    );
    if (!rows[0]) throw new NotFoundException('Lecture not found');
    return rows[0];
  }

  private async usedToday(
    manager: EntityManager,
    user: string,
    kind: 'LECTURE' | 'ASK',
  ) {
    const [{ used }] = await manager.query<{ used: number }[]>(
      `SELECT count(*)::int AS used FROM lecture_helper_usage
       WHERE user_id=$1 AND kind=$2 AND created_at >= ${START_OF_DAY}`,
      [user, kind],
    );
    return used;
  }

  private async reserve(
    manager: EntityManager,
    actor: Actor,
    kind: 'LECTURE' | 'ASK',
    settings: Settings,
  ) {
    await manager.query(`SELECT pg_advisory_xact_lock($1)`, [BUDGET_LOCK]);
    const used = await this.usedToday(manager, actor.userId, kind);
    if (kind === 'LECTURE' && used >= settings.daily_lectures)
      throw limited(
        `You can add ${settings.daily_lectures} lectures a day. Come back tomorrow.`,
      );
    if (kind === 'ASK' && used >= DAILY_QUESTIONS)
      throw limited(
        `You can ask ${DAILY_QUESTIONS} questions a day. Come back tomorrow.`,
      );
    const [{ spent }] = await manager.query<{ spent: number }[]>(
      `SELECT COALESCE(sum(cost_usd),0)::float8 AS spent
       FROM lecture_helper_usage WHERE created_at >= ${START_OF_MONTH}`,
    );
    if (spent + RESERVE[kind] > settings.monthly_budget_usd)
      throw new ServiceUnavailableException(
        'The lecture helper has reached its limit for this month.',
      );
    const [row] = await manager.query<{ id: string }[]>(
      `INSERT INTO lecture_helper_usage(user_id,kind,cost_usd) VALUES($1,$2,$3) RETURNING id`,
      [actor.userId, kind, RESERVE[kind]],
    );
    return row.id;
  }

  /** Record the real price. Failed work never uses up a student's daily share. */
  private async settle(usage: string, cost: number | null, success: boolean) {
    if (!success && cost === 0) {
      await this.db.query(`DELETE FROM lecture_helper_usage WHERE id=$1`, [
        usage,
      ]);
      return;
    }
    await this.db.query(
      `UPDATE lecture_helper_usage
       SET cost_usd=COALESCE($2::numeric,cost_usd), kind=CASE WHEN $3::boolean THEN kind ELSE 'FAILED' END
       WHERE id=$1`,
      [usage, cost, success],
    );
  }

  private assertRoom() {
    if (this.waiting.length >= MAX_WAITING)
      throw new ServiceUnavailableException(
        'Many lectures are being prepared. Try again in a few minutes.',
      );
  }

  private enqueue(job: Job) {
    this.waiting.push(job);
    this.next();
  }

  private next() {
    if (this.running >= RUNNING_AT_ONCE) return;
    const job = this.waiting.shift();
    if (!job) return;
    this.running += 1;
    void this.process(job)
      .catch((error: unknown) =>
        this.logger.error(`Lecture job was lost: ${this.describe(error)}`),
      )
      .finally(() => {
        this.running -= 1;
        this.next();
      });
  }

  private async process(job: Job) {
    // Until the AI is called nothing has been spent.
    let cost: number | null = 0;
    try {
      const [lecture] = await this.db.query<Lecture[]>(
        `SELECT title, pages, words FROM lecture_helper_lectures WHERE id=$1`,
        [job.lecture],
      );
      if (!lecture) return await this.settle(job.usage, 0, false);
      const pages = job.file
        ? await this.read(job.lecture, job.file)
        : (lecture.pages ?? []);
      const result = await this.ai.makeNotes({
        title: lecture.title,
        pages,
        words: lecture.words,
      });
      cost = result.cost;
      await this.settle(job.usage, cost, true);
      await this.db.query(
        `UPDATE lecture_helper_lectures
         SET status='READY', notes=$3::jsonb, failure=NULL, updated_at=clock_timestamp()
         WHERE id=$1 AND attempts=$2 AND status='PROCESSING'`,
        [job.lecture, job.attempt, JSON.stringify(result.value)],
      );
    } catch (error) {
      const known =
        error instanceof LectureFailure || error instanceof LectureAiError;
      if (error instanceof LectureAiError) cost = error.cost;
      this.logger.warn(`Lecture could not be made: ${this.describe(error)}`);
      await this.settle(job.usage, cost, false);
      await this.db.query(
        `UPDATE lecture_helper_lectures
         SET status='FAILED', failure=$3, updated_at=clock_timestamp()
         WHERE id=$1 AND attempts=$2 AND status='PROCESSING'`,
        [job.lecture, job.attempt, known ? error.reason : 'UNEXPECTED'],
      );
    }
  }

  private async read(id: string, file: Buffer): Promise<LecturePage[]> {
    let pages: LecturePage[];
    try {
      const parsed = await this.pdf.extract(file);
      pages = parsed.pages.map((page) => ({
        page: page.page,
        text: page.text.replaceAll('\u0000', '').trim(),
      }));
    } catch {
      throw new LectureFailure('UNREADABLE');
    }
    const characters = pages.reduce((sum, page) => sum + page.text.length, 0);
    if (characters < 200) throw new LectureFailure('NO_TEXT');
    if (characters > MAX_SLIDE_CHARACTERS) throw new LectureFailure('TOO_LONG');
    await this.db.query(
      `UPDATE lecture_helper_lectures SET pages=$2::jsonb WHERE id=$1`,
      [id, JSON.stringify(pages)],
    );
    return pages;
  }

  private describe(error: unknown) {
    return error instanceof Error ? error.message : 'unknown error';
  }
}
