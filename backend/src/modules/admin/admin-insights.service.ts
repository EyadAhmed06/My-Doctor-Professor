import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { NotificationType } from '../../common/entities/notification.entity';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { BundlesService } from '../bundles/bundles.service';
import { NotificationsService } from '../notifications/notifications.service';
import { VisitsService } from '../visits/visits.service';
import type { PendingPaymentDto } from './dtos/admin.dto';
import {
  EMPTY_LECTURES_SQL,
  IS_PENDING_PAYMENT_SQL,
  MOST_STUDIED_SQL,
  NEEDS_SQL,
  PAYERS_SQL,
  PENDING_PAYMENTS_SQL,
  QUESTION_DOCTORS_SQL,
  REMINDER_SEGMENT_SQL,
  REMINDER_STUDENT_SQL,
  SEGMENT_COUNTS_SQL,
  STUDENT_ACCESS_SQL,
  STUDENT_SUMMARY_SQL,
  StudentSegment,
  SUSPECT_ANSWERS_SQL,
  WEEKLY_ACTIVE_SQL,
} from './admin-insights.sql';

type Row = Record<string, unknown>;

const REMINDERS: Record<StudentSegment, { title: string; message: string; target_url: string }> = {
  [StudentSegment.STOPPED]: {
    title: 'Pick up where you left off',
    message: 'Your last lecture is waiting. Ten questions are enough to get going again.',
    target_url: '/dashboard',
  },
  [StudentSegment.NEVER_STARTED]: {
    title: 'Your first practice is ready',
    message: 'Your account is ready. Open a lecture and answer your first few questions.',
    target_url: '/bundles',
  },
  [StudentSegment.ENDS_SOON]: {
    title: 'Your access ends soon',
    message: 'Your access ends within a week. Renew it to keep studying without a break.',
    target_url: '/bundles',
  },
};

@Injectable()
export class AdminInsightsService {
  constructor(
    private readonly db: DataSource,
    private readonly notifications: NotificationsService,
    private readonly bundles: BundlesService,
    private readonly visits: VisitsService,
  ) {}

  async today() {
    const [[needs], weeks, [payers], [segments], visitors] = await Promise.all([
      this.db.query<Row[]>(NEEDS_SQL),
      this.db.query<Row[]>(WEEKLY_ACTIVE_SQL),
      this.db.query<Array<{ ever: number; this_month: number; last_month_same_day: number }>>(PAYERS_SQL),
      this.db.query<Row[]>(SEGMENT_COUNTS_SQL),
      this.visits.counts(),
    ]);
    return {
      needs,
      weeks,
      // A site that has never taken a payment should not show an empty sales figure.
      payers: payers.ever ? { this_month: payers.this_month, last_month_same_day: payers.last_month_same_day } : null,
      segments,
      visitors,
    };
  }

  async segments() {
    const [counts] = await this.db.query<Row[]>(SEGMENT_COUNTS_SQL);
    return counts;
  }

  payments() {
    return this.db.query<Row[]>(PENDING_PAYMENTS_SQL);
  }

  /** Only a payment that is still waiting can be settled; access already granted is never touched. */
  async settlePayment({ bundle_id, student_id, plan }: PendingPaymentDto, confirmed: boolean, actor: AuthenticatedUser) {
    const waiting = await this.db.query<Row[]>(IS_PENDING_PAYMENT_SQL, [bundle_id, student_id, plan ?? null]);
    if (!waiting.length) throw new ConflictException('This payment is no longer waiting');
    if (plan) {
      if (confirmed) await this.bundles.confirmPlanPayment(bundle_id, plan, actor, student_id, {});
      else await this.bundles.revokePlanGrant(bundle_id, plan, actor, student_id);
    } else if (confirmed) await this.bundles.confirmPayment(bundle_id, actor, student_id, {});
    else await this.bundles.revoke(bundle_id, actor, student_id);
    return { confirmed };
  }

  async content() {
    const [suspect_answers, empty_lectures, most_studied] = await Promise.all([
      this.db.query<Row[]>(SUSPECT_ANSWERS_SQL),
      this.db.query<Row[]>(EMPTY_LECTURES_SQL),
      this.db.query<Row[]>(MOST_STUDIED_SQL),
    ]);
    return { suspect_answers, empty_lectures, most_studied };
  }

  async student(id: string) {
    const [[summary], access] = await Promise.all([
      this.db.query<Row[]>(STUDENT_SUMMARY_SQL, [id]),
      this.db.query<Row[]>(STUDENT_ACCESS_SQL, [id]),
    ]);
    if (!summary) throw new NotFoundException('Student not found');
    return { ...summary, access };
  }

  async remindSegment(segment: StudentSegment, actor: AuthenticatedUser) {
    const reminder = REMINDERS[segment];
    const rows = await this.db.query<Array<{ id: string; recently_reminded: boolean }>>(
      REMINDER_SEGMENT_SQL[segment],
      [reminder.title],
    );
    return this.deliver(reminder, rows, actor);
  }

  async remindStudent(id: string, actor: AuthenticatedUser) {
    const [summary] = await this.db.query<Array<{ last_studied_at: Date | null }>>(STUDENT_SUMMARY_SQL, [id]);
    if (!summary) throw new NotFoundException('Student not found');
    const reminder = REMINDERS[summary.last_studied_at ? StudentSegment.STOPPED : StudentSegment.NEVER_STARTED];
    const rows = await this.db.query<Array<{ id: string; recently_reminded: boolean }>>(
      REMINDER_STUDENT_SQL,
      [reminder.title, id],
    );
    if (!rows.length) throw new ConflictException('Reminders can be sent only to active students');
    return this.deliver(reminder, rows, actor);
  }

  async tellDoctor(questionId: string, actor: AuthenticatedUser) {
    const [question] = await this.db.query<Array<{
      id: string; question_text: string; topic_id: string; lecture_id: string; lecture: string;
      week_id: string; course_id: string; doctor_ids: string[];
    }>>(QUESTION_DOCTORS_SQL, [questionId]);
    if (!question) throw new NotFoundException('Question not found');
    if (!question.doctor_ids.length) {
      throw new ConflictException('No active doctor is assigned to this course');
    }
    const scope = new URLSearchParams({
      teaching_context: '1',
      course_id: question.course_id,
      week_id: question.week_id,
      lecture_id: question.lecture_id,
      topic_id: question.topic_id,
      question: question.id,
    });
    const text = question.question_text.replace(/\s+/g, ' ').trim();
    await this.notifications.create({
      title: 'Please check this answer key',
      message: `Most students chose the same option, and the key marks it wrong. Lecture: ${question.lecture}. Question: ${text.length > 300 ? `${text.slice(0, 300)}…` : text}`,
      target_url: `/instructor/questions?${scope}`,
      notification_type: NotificationType.SYSTEM,
      user_ids: question.doctor_ids,
    }, actor);
    return { sent: question.doctor_ids.length };
  }

  private async deliver(
    reminder: { title: string; message: string; target_url: string },
    rows: Array<{ id: string; recently_reminded: boolean }>,
    actor: AuthenticatedUser,
  ) {
    const ids = rows.filter((row) => !row.recently_reminded).map((row) => row.id);
    for (let offset = 0; offset < ids.length; offset += 500) {
      await this.notifications.create({
        ...reminder,
        notification_type: NotificationType.REMINDER,
        user_ids: ids.slice(offset, offset + 500),
      }, actor);
    }
    return { sent: ids.length, already_reminded: rows.length - ids.length };
  }
}
