import { ConflictException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { BundlePlan } from '../../common/entities/bundle-plan-week.entity';
import type { BundlesService } from '../bundles/bundles.service';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import type { NotificationsService } from '../notifications/notifications.service';
import type { VisitsService } from '../visits/visits.service';
import { AdminInsightsService } from './admin-insights.service';
import * as sql from './admin-insights.sql';

describe('AdminInsightsService', () => {
  const actor = { id: 'admin-1' } as AuthenticatedUser;
  const visitors = { today: 2, last_7_days: 5, previous_7_days: 3, total: 9, since: '2027-01-02' };
  const create = jest.fn().mockResolvedValue(undefined);
  const service = (answers: Map<string, unknown[]>) =>
    new AdminInsightsService(
      { query: jest.fn((text: string) => Promise.resolve(answers.get(text) ?? [])) } as unknown as DataSource,
      { create } as unknown as NotificationsService,
      bundles as unknown as BundlesService,
      { counts: () => Promise.resolve(visitors) } as unknown as VisitsService,
    );

  const bundles = { confirmPayment: jest.fn(), confirmPlanPayment: jest.fn(), revoke: jest.fn(), revokePlanGrant: jest.fn() };

  beforeEach(() => jest.clearAllMocks());

  it('settles only a payment that is still waiting', async () => {
    const payment = { bundle_id: 'b', student_id: 's' };
    await expect(service(new Map()).settlePayment(payment, false, actor)).rejects.toBeInstanceOf(ConflictException);
    expect(bundles.revoke).not.toHaveBeenCalled();
    const waiting = service(new Map([[sql.IS_PENDING_PAYMENT_SQL, [{}]]]));
    await waiting.settlePayment(payment, true, actor);
    expect(bundles.confirmPayment).toHaveBeenCalledWith('b', actor, 's', {});
    await waiting.settlePayment({ ...payment, plan: BundlePlan.FINAL }, true, actor);
    expect(bundles.confirmPlanPayment).toHaveBeenCalledWith('b', 'FINAL', actor, 's', {});
    await waiting.settlePayment({ ...payment, plan: BundlePlan.FINAL }, false, actor);
    expect(bundles.revokePlanGrant).toHaveBeenCalledWith('b', 'FINAL', actor, 's');
  });

  it.each([[0, null], [3, { this_month: 2, last_month_same_day: 1 }]])(
    'shows payments only once someone has paid (%i ever)',
    async (ever, expected) => {
      const today = await service(new Map([
        [sql.NEEDS_SQL, [{}]], [sql.SEGMENT_COUNTS_SQL, [{}]],
        [sql.PAYERS_SQL, [{ ever, this_month: 2, last_month_same_day: 1 }]],
      ])).today();
      expect(today.payers).toEqual(expected);
      expect(today.visitors).toEqual(visitors);
    },
  );

  it('reminds a segment without repeating a recent reminder', async () => {
    const rows = [{ id: 'a', recently_reminded: false }, { id: 'b', recently_reminded: true }];
    const result = await service(new Map([[sql.REMINDER_SEGMENT_SQL.STOPPED, rows]]))
      .remindSegment(sql.StudentSegment.STOPPED, actor);
    expect(result).toEqual({ sent: 1, already_reminded: 1 });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ user_ids: ['a'] }), actor);
  });

  it('sends nothing when everyone was reminded, and splits large groups', async () => {
    const reminded = new Map([[sql.REMINDER_SEGMENT_SQL.STOPPED, [{ id: 'a', recently_reminded: true }]]]);
    await service(reminded).remindSegment(sql.StudentSegment.STOPPED, actor);
    expect(create).not.toHaveBeenCalled();
    const many = Array.from({ length: 1001 }, (_, index) => ({ id: String(index), recently_reminded: false }));
    await service(new Map([[sql.REMINDER_SEGMENT_SQL.ENDS_SOON, many]])).remindSegment(sql.StudentSegment.ENDS_SOON, actor);
    expect(create).toHaveBeenCalledTimes(3);
  });

  it('refuses a reminder for an unknown or inactive student', async () => {
    await expect(service(new Map()).remindStudent('x', actor)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service(new Map([[sql.STUDENT_SUMMARY_SQL, [{ last_studied_at: null }]]])).remindStudent('x', actor))
      .rejects.toBeInstanceOf(ConflictException);
  });

  it('sends the doctor a link to the exact question', async () => {
    const question = { id: 'q', question_text: 'Which  sign?', topic_id: 't', lecture_id: 'l', lecture: 'Epilepsy', week_id: 'w', course_id: 'c', doctor_ids: ['d1', 'd2'] };
    await expect(service(new Map([[sql.QUESTION_DOCTORS_SQL, [question]]])).tellDoctor('q', actor)).resolves.toEqual({ sent: 2 });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({
      user_ids: ['d1', 'd2'],
      target_url: '/instructor/questions?teaching_context=1&course_id=c&week_id=w&lecture_id=l&topic_id=t&question=q',
    }), actor);
    await expect(service(new Map([[sql.QUESTION_DOCTORS_SQL, [{ ...question, doctor_ids: [] }]]])).tellDoctor('q', actor))
      .rejects.toBeInstanceOf(ConflictException);
  });
});
