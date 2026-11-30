import { BadRequestException } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { UserBundleUnlock } from '../../common/entities/user-bundle-unlock.entity';
import { BundleCourse } from '../../common/entities/bundle-course.entity';
import {
  BundleEnrollment,
  BundleEnrollmentStatus,
  BundlePaymentStatus,
} from '../../common/entities/bundle-enrollment.entity';
import { BundleInstructor } from '../../common/entities/bundle-instructor.entity';
import { BundlePlanGrant } from '../../common/entities/bundle-plan-grant.entity';
import { BundlePlanWeek } from '../../common/entities/bundle-plan-week.entity';
import { BundleTest } from '../../common/entities/bundle-test.entity';
import { BundleWeek } from '../../common/entities/bundle-week.entity';
import { Bundle, BundleAccessMode, BundleStatus } from '../../common/entities/bundle.entity';
import { Course } from '../../common/entities/course.entity';
import { Test } from '../../common/entities/test.entity';
import { Week } from '../../common/entities/week.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { User, UserRole } from '../users/entities/user.entity';
import { BundlesService } from './bundles.service';

function repo<T>(overrides: Record<string, unknown> = {}) {
  return {
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    count: jest.fn(),
    create: jest.fn((value: unknown) => value),
    save: jest.fn(async (value: unknown) => value),
    delete: jest.fn(),
    createQueryBuilder: jest.fn(),
    ...overrides,
  } as unknown as Repository<T>;
}

describe('BundlesService payment entitlement', () => {
  const bundleId = '11111111-1111-4111-8111-111111111111';
  const studentId = '22222222-2222-4222-8222-222222222222';

  function build(isFree: boolean) {
    const bundle = {
      id: bundleId,
      title: 'Cardiology',
      slug: 'cardiology',
      description: null,
      academicYear: 3,
      status: BundleStatus.PUBLISHED,
      accessMode: BundleAccessMode.PUBLIC,
      isFree,
      priceAmount: isFree ? null : '750.00',
      priceCurrency: 'EGP',
      enrollmentCodeHash: null,
      availableFrom: null,
      availableUntil: null,
      createdBy: '33333333-3333-4333-8333-333333333333',
    } as Bundle;
    let saved: BundleEnrollment | null = null;
    const bundles = repo<Bundle>({ findOne: jest.fn().mockResolvedValue(bundle) });
    const enrollments = repo<BundleEnrollment>({
      findOne: jest.fn().mockImplementation(async (options: { where?: { id?: string } }) => options.where?.id && saved ? { ...saved, bundle } : null),
      create: jest.fn((value: Partial<BundleEnrollment>) => ({ id: '44444444-4444-4444-8444-444444444444', ...value })),
      save: jest.fn(async (value: BundleEnrollment) => {
        saved = value;
        return value;
      }),
    });
    const service = new BundlesService(
      bundles,
      repo<BundleCourse>(),
      repo<BundleWeek>(),
      repo<BundleTest>(),
      repo<BundleInstructor>(),
      enrollments,
      repo<BundlePlanWeek>(),
      repo<BundlePlanGrant>(),
      repo<Course>(),
      repo<Week>(),
      repo<Test>(),
      repo<User>(),
      {} as DataSource,
      {} as NotificationsService,
    );
    return { service, enrollments, getSaved: () => saved };
  }

  it('creates paid public enrollment as locked pending payment', async () => {
    const { service, getSaved } = build(false);
    const result = await service.enrollPublic(bundleId, studentId);
    expect(getSaved()).toEqual(expect.objectContaining({
      status: BundleEnrollmentStatus.REVOKED,
      paymentStatus: BundlePaymentStatus.PENDING,
    }));
    expect(result).toEqual(expect.objectContaining({
      accessible: false,
      payment_required: true,
      access_status: 'PENDING_PAYMENT',
    }));
  });

  it('creates free public enrollment with immediate active entitlement', async () => {
    const { service, getSaved } = build(true);
    const result = await service.enrollPublic(bundleId, studentId);
    expect(getSaved()).toEqual(expect.objectContaining({
      status: BundleEnrollmentStatus.ACTIVE,
      paymentStatus: BundlePaymentStatus.NOT_REQUIRED,
    }));
    expect(result).toEqual(expect.objectContaining({
      accessible: true,
      payment_required: false,
      access_status: 'ACTIVE',
    }));
  });

  it('rejects creation of a paid bundle without a positive price', async () => {
    const { service } = build(false);
    await expect(service.create({
      userId: '33333333-3333-4333-8333-333333333333',
      sessionId: '55555555-5555-4555-8555-555555555555',
      email: 'instructor@example.test',
      role: UserRole.INSTRUCTOR,
    }, {
      title: 'Paid bundle',
      slug: 'paid-bundle',
      academic_year: 3,
      is_free: false,
    })).rejects.toBeInstanceOf(BadRequestException);
  });

  it('removes an unpublished bundle from the student bundle list', async () => {
    const { service, enrollments } = build(true);
    const published = { id: 'published', title: 'Published bundle', status: BundleStatus.PUBLISHED, isFree: true } as Bundle;
    const unpublished = { id: 'draft', title: 'Unpublished bundle', status: BundleStatus.DRAFT, isFree: true } as Bundle;
    (enrollments.find as jest.Mock).mockResolvedValue([
      { bundle: unpublished, status: BundleEnrollmentStatus.ACTIVE, paymentStatus: BundlePaymentStatus.NOT_REQUIRED },
      { bundle: published, status: BundleEnrollmentStatus.ACTIVE, paymentStatus: BundlePaymentStatus.NOT_REQUIRED },
    ]);

    const result = await service.mine(studentId);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(expect.objectContaining({ id: published.id }));
  });

  it('resolves admin-revoked enrollment on paid bundle as REVOKED not PENDING_PAYMENT', async () => {
    const { service, enrollments } = build(false);
    const bundle = {
      id: bundleId, title: 'Paid bundle', status: BundleStatus.PUBLISHED, isFree: false,
    } as Bundle;
    (enrollments.find as jest.Mock).mockResolvedValue([
      {
        bundle,
        status: BundleEnrollmentStatus.REVOKED,
        paymentStatus: BundlePaymentStatus.CANCELLED,
      },
    ]);

    const result = await service.mine(studentId);

    expect(result).toHaveLength(0);
  });

  it('resolves admin-revoked enrollment with PAID paymentStatus as REVOKED', async () => {
    const { service, enrollments } = build(false);
    const bundle = {
      id: bundleId, title: 'Paid bundle', status: BundleStatus.PUBLISHED, isFree: false,
    } as Bundle;
    (enrollments.find as jest.Mock).mockResolvedValue([
      {
        bundle,
        status: BundleEnrollmentStatus.REVOKED,
        paymentStatus: BundlePaymentStatus.PAID,
      },
    ]);

    const result = await service.mine(studentId);

    expect(result).toHaveLength(0);
  });

  it('resolves self-enrolled pending payment as PENDING_PAYMENT', async () => {
    const { service, enrollments } = build(false);
    const bundle = {
      id: bundleId, title: 'Paid bundle', status: BundleStatus.PUBLISHED, isFree: false,
    } as Bundle;
    (enrollments.find as jest.Mock).mockResolvedValue([
      {
        bundle,
        status: BundleEnrollmentStatus.REVOKED,
        paymentStatus: BundlePaymentStatus.PENDING,
      },
    ]);

    const result = await service.mine(studentId);

    expect(result).toHaveLength(1);
    expect(result[0]).toEqual(expect.objectContaining({
      access_status: 'PENDING_PAYMENT',
      accessible: false,
      payment_required: true,
    }));
  });

  it('filters catalog bundles by requested semester', async () => {
    const { service } = build(true);
    const bundleS3 = { id: 's3', title: 'Year 2 — Semester 3', slug: 'year-2-semester-3', academicYear: 2, status: BundleStatus.PUBLISHED, accessMode: BundleAccessMode.PUBLIC } as Bundle;
    const bundleS4 = { id: 's4', title: 'Year 2 — Semester 4', slug: 'year-2-semester-4', academicYear: 2, status: BundleStatus.PUBLISHED, accessMode: BundleAccessMode.PUBLIC } as Bundle;

    jest.spyOn(service['bundles'], 'createQueryBuilder').mockReturnValue({
      where: jest.fn().mockReturnThis(),
      andWhere: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      addOrderBy: jest.fn().mockReturnThis(),
      getMany: jest.fn().mockResolvedValue([bundleS3, bundleS4]),
    } as any);

    const result = await service.catalog(undefined, 3);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('s3');
    expect(result[0].semesterNumber).toBe(3);
  });

  it('lets an unassigned instructor delete an enrolled bundle and its access records in one transaction', async () => {
    const { service } = build(false);
    const manager = {
      findOne: jest.fn().mockResolvedValue({ id: bundleId }),
      delete: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    const transaction = jest.fn(async work => work(manager));
    service['dataSource'] = { transaction } as unknown as DataSource;

    await service.deleteBundle(bundleId, { userId: studentId, role: UserRole.INSTRUCTOR } as any);

    expect(transaction).toHaveBeenCalledTimes(1);
    expect(manager.findOne).toHaveBeenCalledWith(Bundle, {
      where: { id: bundleId }, lock: { mode: 'pessimistic_write' },
    });
    expect(manager.delete.mock.calls.map(call => call[0])).toEqual([
      UserBundleUnlock, BundlePlanGrant, BundleEnrollment, BundlePlanWeek,
      BundleTest, BundleWeek, BundleCourse, BundleInstructor, Bundle,
    ]);
    for (const call of manager.delete.mock.calls.slice(0, -1)) {
      expect(call[1]).toEqual({ bundleId });
    }
    expect(manager.delete).toHaveBeenLastCalledWith(Bundle, bundleId);
  });

  it('rejects student bundle deletion before starting a transaction', async () => {
    const { service } = build(false);
    const transaction = jest.fn();
    service['dataSource'] = { transaction } as unknown as DataSource;
    await expect(service.deleteBundle(bundleId, {
      userId: studentId, role: UserRole.STUDENT,
    } as any)).rejects.toThrow('Instructor access required');
    expect(transaction).not.toHaveBeenCalled();
  });

  it('restricts student mine() bundles to student current semester', async () => {
    const { service, enrollments } = build(true);
    const bundleS3 = { id: 's3', title: 'Year 2 — Semester 3', slug: 'year-2-semester-3', academicYear: 2, status: BundleStatus.PUBLISHED, isFree: true } as Bundle;
    const bundleS4 = { id: 's4', title: 'Year 2 — Semester 4', slug: 'year-2-semester-4', academicYear: 2, status: BundleStatus.PUBLISHED, isFree: true } as Bundle;

    (enrollments.find as jest.Mock).mockResolvedValue([
      { bundle: bundleS3, status: BundleEnrollmentStatus.ACTIVE, paymentStatus: BundlePaymentStatus.NOT_REQUIRED },
      { bundle: bundleS4, status: BundleEnrollmentStatus.ACTIVE, paymentStatus: BundlePaymentStatus.NOT_REQUIRED },
    ]);

    // Mock student repository returning currentSemester: 3
    service['dataSource'] = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue({ userId: studentId, currentSemester: 3 }),
      }),
      query: jest.fn().mockResolvedValue([]),
    } as any;

    const result = await service.mine(studentId);
    expect(result).toHaveLength(1);
    expect(result[0].id).toBe('s3');
    expect(result[0].semesterNumber).toBe(3);
  });

  it('rejects public enrollment for bundles not matching student semester', async () => {
    const { service } = build(true);
    const bundleS4 = { id: 'bundle-s4', title: 'Year 2 — Semester 4', slug: 'year-2-semester-4', academicYear: 2, status: BundleStatus.PUBLISHED, accessMode: BundleAccessMode.PUBLIC, isFree: true } as Bundle;

    jest.spyOn(service, 'requireBundle').mockResolvedValue(bundleS4);
    service['dataSource'] = {
      getRepository: jest.fn().mockReturnValue({
        findOne: jest.fn().mockResolvedValue({ userId: studentId, currentSemester: 3 }),
      }),
      query: jest.fn().mockResolvedValue([]),
    } as any;

    await expect(service.enrollPublic('bundle-s4', studentId)).rejects.toThrow('You can only enroll in bundles for your current semester');
  });
});

describe('BundlesService locked weeks', () => {
  it('shows only week numbers for excluded weeks and never falls back when selected weeks are filtered out', async () => {
    const course = { id: 'course-1', weeks: [
      { id: 'week-1', weekNumber: 1, lectures: [{ id: 'lecture-1', isPublished: true }] },
      { id: 'week-2', weekNumber: 2, title: 'Unreleased title', lectures: [{ id: 'secret-lecture' }] },
    ] };
    const findCourses = jest.fn().mockResolvedValue([{ courseId: course.id, course }]);
    const findWeeks = jest.fn().mockResolvedValue([{ weekId: 'week-1', week: { ...course.weeks[0], courseId: course.id } }]);
    const courseLinks = repo<BundleCourse>({ find: findCourses });
    const weekLinks = repo<BundleWeek>({ find: findWeeks });
    const service = new BundlesService(
      repo<Bundle>(), courseLinks, weekLinks, repo<BundleTest>({ find: jest.fn().mockResolvedValue([]) }), repo<BundleInstructor>(),
      repo<BundleEnrollment>(), repo<BundlePlanWeek>(), repo<BundlePlanGrant>(),
      repo<Course>(), repo<Week>(), repo<Test>(), repo<User>(),
      { query: jest.fn().mockImplementation(async (sql: string) => sql.includes('SELECT topic.id') ? [
        { id: 'topic-1', lecture_id: 'lecture-1', topic_name: 'Diabetes', mcq_count: 12 },
        { id: 'secret-topic', lecture_id: 'secret-lecture', topic_name: 'Hidden section', mcq_count: 20 },
      ] : []) } as unknown as DataSource,
      {} as NotificationsService,
    );
    const access = jest.spyOn(service, 'getAccessible').mockResolvedValue({ visible_week_ids: [] } as never);
    const result = await service.getContent('bundle-1', { role: UserRole.STUDENT } as never);
    expect(result.courses[0].weeks).toEqual([]);
    expect(result.courses[0].locked_weeks).toEqual([{ week_number: 1 }, { week_number: 2 }]);
    expect(JSON.stringify(result.courses)).not.toContain('Unreleased title');
    expect(JSON.stringify(result.courses)).not.toContain('secret-lecture');
    access.mockResolvedValue({ visible_week_ids: null } as never);
    const selected = await service.getContent('bundle-1', { role: UserRole.STUDENT } as never);
    expect(selected.courses[0].weeks.map((week) => week.id)).toEqual(['week-1']);
    expect(selected.courses[0].locked_weeks).toEqual([{ week_number: 2 }]);
    expect(selected.courses[0].weeks[0].lectures[0].topics).toEqual([{ id: 'topic-1', topicName: 'Diabetes', mcq_count: 12 }]);
    expect(JSON.stringify(selected.courses)).not.toContain('Hidden section');
    findCourses.mockResolvedValue([{ courseId: course.id, course, plannedWeekCount: 4 }]);
    const planned = await service.getContent('bundle-1', { role: UserRole.STUDENT } as never);
    expect(planned.courses[0].locked_weeks).toEqual([{ week_number: 2 }, { week_number: 3 }, { week_number: 4 }]);
    findWeeks.mockResolvedValue([]);
    const unopened = await service.getContent('bundle-1', { role: UserRole.STUDENT } as never);
    expect(unopened.courses[0].weeks).toEqual([]);
    expect(unopened.courses[0].locked_weeks).toEqual([{ week_number: 1 }, { week_number: 2 }, { week_number: 3 }, { week_number: 4 }]);
  });
});
