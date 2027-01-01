import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Brackets,
  DataSource,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { Bundle } from '../../common/entities/bundle.entity';
import { BundleCourse } from '../../common/entities/bundle-course.entity';
import { BundleInstructor } from '../../common/entities/bundle-instructor.entity';
import { CourseInstructor } from '../../common/entities/course-instructor.entity';
import { Course } from '../../common/entities/course.entity';
import { Lecture } from '../../common/entities/lecture.entity';
import {
  Resource,
  UploadStatus,
} from '../../common/entities/resource.entity';
import { Semester } from '../../common/entities/semester.entity';
import { Topic } from '../../common/entities/topic.entity';
import { Week } from '../../common/entities/week.entity';
import { NotificationType } from '../../common/entities/notification.entity';
import { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { BundleAccessService } from '../bundle-access/bundle-access.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Instructor } from '../users/entities/instructor.entity';
import { UserRole } from '../users/entities/user.entity';
import {
  CourseQueryDto,
  CreateCourseDto,
  CreateLectureDto,
  CreateResourceDto,
  CreateSemesterDto,
  CreateTopicDto,
  CreateWeekDto,
  UpdateCourseDto,
  UpdateLectureDto,
  UpdateSemesterDto,
  UpdateTopicDto,
  UpdateWeekDto,
  UploadResourceDto,
  UpdateResourceDto,
} from './dtos/academic.dto';
import {
  ResourceStorageService,
  UploadedResourceFile,
} from './resource-storage.service';

export interface Paginated<T> {
  data: T[];
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

@Injectable()
export class AcademicService {
  constructor(
    @InjectRepository(Semester)
    private readonly semesters: Repository<Semester>,
    @InjectRepository(Course)
    private readonly courses: Repository<Course>,
    @InjectRepository(CourseInstructor)
    private readonly courseInstructors: Repository<CourseInstructor>,
    @InjectRepository(Week)
    private readonly weeks: Repository<Week>,
    @InjectRepository(Lecture)
    private readonly lectures: Repository<Lecture>,
    @InjectRepository(Topic)
    private readonly topics: Repository<Topic>,
    @InjectRepository(Resource)
    private readonly resources: Repository<Resource>,
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly resourceStorage: ResourceStorageService,
    private readonly notifications: NotificationsService,
    private readonly bundleAccess: BundleAccessService,
  ) {}

  async createSemester(dto: CreateSemesterDto): Promise<Semester> {
    return this.saveUnique(
      () => this.semesters.save(this.semesters.create({
        semesterNumber: dto.semester_number,
        title: dto.title?.trim() || null,
        description: dto.description?.trim() || null,
      })),
      'Semester number already exists',
    );
  }

  listSemesters(): Promise<Semester[]> {
    return this.semesters.find({
      order: { semesterNumber: 'ASC' },
    });
  }

  async getSemester(id: string, actor: AuthenticatedUser): Promise<Semester> {
    const semester = await this.semesters.findOne({ where: { id } });
    if (!semester) throw new NotFoundException('Semester not found');
    const coursePage = await this.listCourses({ semester_id: id, page: 1, limit: 100 }, actor);
    semester.courses = coursePage.data;
    return semester;
  }

  async updateSemester(id: string, dto: UpdateSemesterDto): Promise<Semester> {
    const semester = await this.requireSemester(id);
    if (dto.title !== undefined) semester.title = dto.title.trim() || null;
    if (dto.description !== undefined) {
      semester.description = dto.description.trim() || null;
    }
    return this.semesters.save(semester);
  }

  async deleteSemester(id: string): Promise<void> {
    const semester = await this.semesters.findOne({
      where: { id },
      relations: { courses: true },
    });
    if (!semester) throw new NotFoundException('Semester not found');
    if (semester.courses.length > 0) {
      throw new ConflictException('Semester cannot be deleted while it contains courses');
    }
    await this.removeProtected(() => this.semesters.remove(semester));
  }

  async createCourse(
    semesterId: string,
    dto: CreateCourseDto,
    actor: AuthenticatedUser,
  ): Promise<Course> {
    await this.requireSemester(semesterId);
    return this.saveUnique(
      () => this.dataSource.transaction(async (manager) => {
        const bundleIds = dto.bundle_ids ?? [];
        if (bundleIds.length) {
          // The directory includes read-only bundles. Lock the assignments until commit.
          const eligible = actor.role === UserRole.SYSTEM_ADMIN
            ? await manager.find(Bundle, {
                where: { id: In(bundleIds) }, select: { id: true }, lock: { mode: 'pessimistic_read' },
              })
            : await manager.find(BundleInstructor, {
                where: { instructorId: actor.userId, bundleId: In(bundleIds) },
                lock: { mode: 'pessimistic_read' },
              });
          if (eligible.length !== bundleIds.length) {
            throw new ForbiddenException('A selected bundle is no longer available to you. Refresh and select your bundles again.');
          }
        }
        const course = await manager.save(Course, manager.create(Course, {
          semesterId,
          courseCode: dto.course_code.trim().toUpperCase(),
          courseName: dto.course_name.trim(),
          slug: this.normalizeSlug(dto.slug),
          description: dto.description?.trim() || null,
          creditHours: dto.credit_hours ?? null,
          displayOrder: dto.display_order ?? 1,
          isActive: true,
        }));
        if (actor.role === UserRole.INSTRUCTOR) {
          await manager.save(CourseInstructor, manager.create(CourseInstructor, {
            courseId: course.id,
            instructorId: actor.userId,
          }));
        }
        if (bundleIds.length) {
          await manager.insert(BundleCourse, bundleIds.map(bundleId => ({ bundleId, courseId: course.id })));
        }
        return course;
      }),
      'Course code or slug already exists'
    );
  }

  async listCourses(
    query: CourseQueryDto,
    actor: AuthenticatedUser,
  ): Promise<Paginated<Course>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const builder = this.courses
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.semester', 'semester')
      .orderBy('semester.semesterNumber', 'ASC')
      .addOrderBy('course.displayOrder', 'ASC')
      .addOrderBy('course.courseName', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    if (query.semester_id) {
      builder.andWhere('course.semester_id = :semesterId', {
        semesterId: query.semester_id,
      });
    }
    if (actor.role === UserRole.STUDENT) {
      builder.andWhere('course.is_active = TRUE');
      this.bundleAccess.applyStudentAccessScope(builder, 'course', actor.userId);
    } else if (query.is_active !== undefined) {
      builder.andWhere('course.is_active = :isActive', {
        isActive: query.is_active,
      });
    }
    if (query.search) {
      builder.andWhere(
        new Brackets((where) => {
          where
            .where('course.course_name ILIKE :search')
            .orWhere('course.course_code ILIKE :search');
        }),
        { search: `%${query.search.trim()}%` },
      );
    }

    const [data, total] = await builder.getManyAndCount();
    return {
      data,
      page,
      limit,
      total,
      total_pages: Math.ceil(total / limit),
    };
  }

  async getCourse(id: string, role: UserRole, studentId?: string): Promise<Course> {
    const course = await this.courses.findOne({
      where: { id },
      relations: {
        semester: true,
        weeks: { lectures: { topics: true, resources: true } },
      },
      order: {
        weeks: {
          displayOrder: 'ASC',
          lectures: {
            displayOrder: 'ASC',
            topics: { displayOrder: 'ASC' },
          },
        },
      },
    });
    if (!course || (role === UserRole.STUDENT && !course.isActive)) {
      throw new NotFoundException('Course not found');
    }
    if (role === UserRole.STUDENT) {
      const visibleWeekIds = new Set(await this.accessibleWeekIds(studentId || '', id));
      course.weeks = course.weeks.filter((week) => visibleWeekIds.has(week.id));
      for (const week of course.weeks) {
        if (week.isLocked) {
          week.lectures = [];
          continue;
        }
        week.lectures = week.lectures.filter((lecture) => lecture.isPublished);
        for (const lecture of week.lectures) {
          if (lecture.isLocked) {
            lecture.topics = [];
            lecture.resources = [];
          }
        }
      }
    }
    return course;
  }

  async updateCourse(id: string, dto: UpdateCourseDto, actor: AuthenticatedUser): Promise<Course> {
    await this.assertCourseManager(id, actor);
    const course = await this.requireCourse(id);
    if (dto.course_name !== undefined) course.courseName = dto.course_name.trim();
    if (dto.slug !== undefined) course.slug = this.normalizeSlug(dto.slug);
    if (dto.description !== undefined) {
      course.description = dto.description.trim() || null;
    }
    if (dto.credit_hours !== undefined) course.creditHours = dto.credit_hours;
    if (dto.is_active !== undefined) course.isActive = dto.is_active;
    if (dto.display_order !== undefined) course.displayOrder = dto.display_order;
    return this.saveUnique(
      () => this.courses.save(course),
      'Course slug already exists',
    );
  }

  async deleteCourse(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.assertCourseManager(id, actor);
    const course = await this.courses.findOne({
      where: { id },
      withDeleted: true, // Archived weeks retain their course and student history.
      relations: { weeks: true },
    });
    if (!course) throw new NotFoundException('Course not found');
    if (course.weeks.length > 0) {
      throw new ConflictException('Course cannot be deleted while it contains weeks');
    }
    await this.removeProtected(() => this.courses.remove(course));
  }

  async createWeek(courseId: string, dto: CreateWeekDto, actor: AuthenticatedUser): Promise<Week> {
    await this.assertCourseManager(courseId, actor);
    await this.requireCourse(courseId);
    const week=await this.saveUnique(
      () => this.weeks.save(this.weeks.create({
        courseId,
        weekNumber: dto.week_number,
        showNumber: dto.show_number ?? true,
        title: dto.title?.trim() || null,
        description: dto.description?.trim() || null,
        displayOrder: dto.display_order ?? dto.week_number,
      })),
      'Week number already exists in this course',
    );
    await this.dataSource.query(`
      INSERT INTO bundle_weeks(bundle_id,week_id)
      SELECT bundle_course.bundle_id,w.id
      FROM bundle_courses bundle_course
      JOIN weeks w ON w.course_id=bundle_course.course_id AND w.archived_at IS NULL
      JOIN bundles bundle ON bundle.id=bundle_course.bundle_id
      WHERE bundle_course.course_id=$2 AND bundle.status='PUBLISHED'
        -- The first explicit week must not hide earlier weeks created while in draft.
        AND (w.id=$1 OR (bundle_course.planned_week_count IS NULL AND NOT EXISTS (
          SELECT 1 FROM bundle_weeks bw JOIN weeks prior ON prior.id=bw.week_id
          WHERE bw.bundle_id=bundle_course.bundle_id AND prior.course_id=$2
        )))
      ON CONFLICT(bundle_id,week_id) DO NOTHING
    `,[week.id,courseId]);
    await this.notifications.notifyWeekStudents(week.id,{
      title:'New week available',
      message:`${week.title||`Week ${week.weekNumber}`} was added to your subscribed curriculum.`,
      target_url:'/bundles?tab=curriculum',
      notification_type:NotificationType.COURSE,
    },actor);
    return week;
  }

  async listWeeks(courseId: string, role: UserRole, studentId?: string): Promise<Week[]> {
    await this.getCourse(courseId, role, studentId);
    const weeks = await this.weeks.find({
      where: { courseId },
      relations: { lectures: true },
      order: {
        displayOrder: 'ASC',
        lectures: { displayOrder: 'ASC' },
      },
    });
    if (role === UserRole.STUDENT) {
      const visibleWeekIds = new Set(await this.accessibleWeekIds(studentId || '', courseId));
      const visible = weeks.filter((week) => visibleWeekIds.has(week.id));
      for (const week of visible) {
        week.lectures = week.isLocked
          ? []
          : week.lectures.filter((lecture) => lecture.isPublished);
      }
      return visible;
    }
    return weeks;
  }

  async getWeek(id: string, role: UserRole): Promise<Week> {
    const week = await this.weeks.findOne({
      where: { id },
      relations: {
        course: true,
        lectures: { topics: true, resources: true },
      },
      order: {
        lectures: {
          displayOrder: 'ASC',
          topics: { displayOrder: 'ASC' },
        },
      },
    });
    if (
      !week ||
      (role === UserRole.STUDENT && (!week.course.isActive || week.isLocked))
    ) {
      throw new NotFoundException('Week not found');
    }
    if (role === UserRole.STUDENT) {
      week.lectures = week.lectures.filter((lecture) => lecture.isPublished);
      for (const lecture of week.lectures) {
        if (lecture.isLocked) {
          lecture.topics = [];
          lecture.resources = [];
        }
      }
    }
    return week;
  }

  async updateWeek(id: string, dto: UpdateWeekDto, actor: AuthenticatedUser): Promise<Week> {
    await this.assertWeekManager(id, actor);
    const week = await this.requireWeek(id);
    if (dto.title !== undefined) week.title = dto.title.trim() || null;
    if (dto.show_number !== undefined) week.showNumber = dto.show_number;
    if (dto.description !== undefined) week.description = dto.description.trim() || null;
    if (dto.is_locked !== undefined) week.isLocked = dto.is_locked;
    if (dto.display_order !== undefined) week.displayOrder = dto.display_order;
    const saved=await this.weeks.save(week);
    await this.notifications.notifyWeekStudents(saved.id,{
      title:'Curriculum week updated',
      message:`${saved.title||`Week ${saved.weekNumber}`} has new curriculum information.`,
      target_url:'/bundles?tab=curriculum',
      notification_type:NotificationType.COURSE,
    },actor);
    return saved;
  }

  async archiveWeek(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.assertWeekManager(id, actor);
    await this.weeks.softDelete(id);
  }

  async deleteWeek(id: string, actor: AuthenticatedUser, includeContent = false): Promise<void> {
    await this.assertWeekManager(id, actor);
    const week = await this.weeks.findOne({
      where: { id },
      relations: { lectures: true },
    });
    if (!week) throw new NotFoundException('Week not found');
    if (!includeContent && week.lectures.length > 0) {
      throw new ConflictException('Week contains lectures. Use the separate Delete week and content action to request a full deletion.');
    }
    if (!includeContent) {
      await this.removeProtected(() => this.weeks.remove(week));
      return;
    }
    // Everything succeeds atomically or is rolled back. Never disable FK
    // constraints or remove protected student progress/attempt records.
    try {
      await this.dataSource.transaction(async (manager) => {
        const current = await manager.findOne(Week, { where: { id }, lock: { mode: 'pessimistic_write' } });
        if (!current) throw new NotFoundException('Week not found');
        // Deletion is not allowed if student progress or assessment attempts
        // reference any part of this week. The transaction rolls back if an
        // unforeseen FK constraint prevents the deletion as well.
        const activity = await manager.query(`
          SELECT (
            (SELECT COUNT(*) FROM student_lecture_progress slp JOIN lectures l ON l.id=slp.lecture_id WHERE l.week_id=$1)
            + (SELECT COUNT(*) FROM student_topic_progress stp JOIN topics t ON t.id=stp.topic_id JOIN lectures l ON l.id=t.lecture_id WHERE l.week_id=$1)
            + (SELECT COUNT(*) FROM student_question_progress sqp JOIN questions q ON q.id=sqp.question_id JOIN topics t ON t.id=q.topic_id JOIN lectures l ON l.id=t.lecture_id WHERE l.week_id=$1)
            + (SELECT COUNT(*) FROM student_answers sa JOIN questions q ON q.id=sa.question_id JOIN topics t ON t.id=q.topic_id JOIN lectures l ON l.id=t.lecture_id WHERE l.week_id=$1)
            + (SELECT COUNT(*) FROM test_questions tq JOIN questions q ON q.id=tq.question_id JOIN topics t ON t.id=q.topic_id JOIN lectures l ON l.id=t.lecture_id WHERE l.week_id=$1)
          ) AS records
        `, [id]);
        if (Number(activity[0]?.records || 0) > 0) {
          throw new ConflictException('Week contains student progress, answers, or assessments. Deletion was cancelled to protect historical records.');
        }
        // Bundle membership is a direct RESTRICT reference to weeks and must
        // be detached inside the same transaction as the week deletion.
        await manager.query('DELETE FROM bundle_weeks WHERE week_id = $1', [id]);
        await manager.delete(Week, id);
      });
    } catch (error) {
      if (error instanceof QueryFailedError) {
        throw new ConflictException('Week could not be deleted because dependent student history or protected content still references it. No changes were applied.');
      }
      throw error;
    }
  }

  async createLecture(weekId: string, dto: CreateLectureDto, actor: AuthenticatedUser): Promise<Lecture> {
    await this.assertWeekManager(weekId, actor);
    await this.requireWeek(weekId);
    return this.saveUnique(
      () => this.lectures.save(this.lectures.create({
        weekId,
        lectureNumber: dto.lecture_number,
        title: dto.title.trim(),
        description: dto.description?.trim() || null,
        estimatedDurationMinutes: dto.estimated_duration_minutes ?? null,
        displayOrder: dto.display_order ?? dto.lecture_number,
        isPublished: false,
      })),
      'Lecture number already exists in this week',
    );
  }

  async listLectures(weekId: string, role: UserRole): Promise<Lecture[]> {
    const week = await this.weeks.findOne({
      where: { id: weekId },
      relations: { course: true },
    });
    if (!week || (role === UserRole.STUDENT && !week.course.isActive)) {
      throw new NotFoundException('Week not found');
    }
    const lectures = await this.lectures.find({
      where: {
        weekId,
        ...(role === UserRole.STUDENT ? { isPublished: true } : {}),
      },
      relations: { topics: true, resources: true },
      order: {
        displayOrder: 'ASC',
        topics: { displayOrder: 'ASC' },
      },
    });
    if (role === UserRole.STUDENT) {
      for (const lecture of lectures) {
        if (lecture.isLocked) {
          lecture.topics = [];
          lecture.resources = [];
        }
      }
    }
    return lectures;
  }

  async getLecture(id: string, role: UserRole): Promise<Lecture> {
    const lecture = await this.lectures.findOne({
      where: { id },
      relations: {
        week: { course: true },
        topics: true,
        resources: true,
      },
      order: { topics: { displayOrder: 'ASC' } },
    });
    if (
      !lecture ||
      (role === UserRole.STUDENT &&
        (!lecture.isPublished ||
          lecture.isLocked ||
          lecture.week.isLocked ||
          !lecture.week.course.isActive))
    ) {
      throw new NotFoundException('Lecture not found');
    }
    return lecture;
  }

  async updateLecture(id: string, dto: UpdateLectureDto, actor: AuthenticatedUser): Promise<Lecture> {
    await this.assertLectureManager(id, actor);
    const lecture = await this.requireLecture(id);
    const wasPublished=lecture.isPublished;
    if (dto.title !== undefined) lecture.title = dto.title.trim();
    if (dto.description !== undefined) lecture.description = dto.description.trim() || null;
    if (dto.estimated_duration_minutes !== undefined) lecture.estimatedDurationMinutes = dto.estimated_duration_minutes;
    if (dto.display_order !== undefined) lecture.displayOrder = dto.display_order;
    if (dto.is_locked !== undefined) lecture.isLocked = dto.is_locked;
    if (dto.is_published !== undefined) {
      if (dto.is_published) {
        const [topicCount, resourceCount] = await Promise.all([
          this.topics.count({ where: { lectureId: id } }),
          this.resources.count({ where: { lectureId: id } }),
        ]);
        if (topicCount === 0 && resourceCount === 0) {
          throw new ConflictException('Lecture requires at least one topic or resource before publishing');
        }
      }
      lecture.isPublished = dto.is_published;
    }
    const saved=await this.lectures.save(lecture);
    if(!wasPublished&&saved.isPublished) {
      await this.notifications.notifyWeekStudents(saved.weekId,{
        title:'New lecture published',
        message:`${saved.title} is now available in your subscribed bundle.`,
        target_url:'/bundles?tab=curriculum',
        notification_type:NotificationType.LECTURE,
      },actor);
    } else if(wasPublished&&saved.isPublished&&Object.keys(dto).some((key)=>key!=='is_published')) {
      await this.notifications.notifyWeekStudents(saved.weekId,{
        title:'Lecture updated',
        message:`${saved.title} has been updated by your instructor.`,
        target_url:'/bundles?tab=curriculum',
        notification_type:NotificationType.LECTURE,
      },actor);
    }
    return saved;
  }

  async deleteLecture(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.assertLectureManager(id, actor);
    const lecture = await this.lectures.findOne({
      where: { id },
      relations: { topics: true, resources: true },
    });
    if (!lecture) throw new NotFoundException('Lecture not found');
    if (lecture.topics.length > 0 || lecture.resources.length > 0) {
      throw new ConflictException(
        'Lecture cannot be deleted while it contains topics or resources',
      );
    }
    await this.removeProtected(() => this.lectures.remove(lecture));
  }

  async createTopic(lectureId: string, dto: CreateTopicDto, actor: AuthenticatedUser): Promise<Topic> {
    await this.assertLectureManager(lectureId, actor);
    const lecture = await this.requireLecture(lectureId);
    if (lecture.isPublished) {
      throw new ConflictException('Unpublish the lecture before changing its topics');
    }
    return this.topics.save(this.topics.create({
      lectureId,
      topicName: dto.topic_name.trim(),
      description: dto.description?.trim() || null,
      displayOrder: dto.display_order ?? 1,
    }));
  }

  async listTopics(lectureId: string, role: UserRole): Promise<Topic[]> {
    await this.getLecture(lectureId, role);
    const topics = await this.topics.find({
      where: { lectureId },
      order: { displayOrder: 'ASC', topicName: 'ASC' },
    });
    if (role === UserRole.STUDENT) {
      for (const topic of topics) {
        if (topic.isLocked) topic.description = null;
      }
    }
    return topics;
  }

  async getTopic(id: string, role: UserRole): Promise<Topic> {
    const topic = await this.topics.findOne({
      where: { id },
      relations: { lecture: { week: { course: true } } },
    });
    if (
      !topic ||
      (role === UserRole.STUDENT &&
        (topic.isLocked ||
          topic.lecture.isLocked ||
          topic.lecture.week.isLocked ||
          !topic.lecture.isPublished ||
          !topic.lecture.week.course.isActive))
    ) {
      throw new NotFoundException('Topic not found');
    }
    return topic;
  }

  async updateTopic(id: string, dto: UpdateTopicDto, actor: AuthenticatedUser): Promise<Topic> {
    await this.assertTopicManager(id, actor);
    const topic = await this.topics.findOne({
      where: { id },
      relations: { lecture: true },
    });
    if (!topic) throw new NotFoundException('Topic not found');
    const changesPublishedContent = Object.keys(dto).some((key) => key !== 'is_locked');
    if (topic.lecture.isPublished && changesPublishedContent) {
      throw new ConflictException('Unpublish the lecture before changing its topics');
    }
    if (dto.topic_name !== undefined) topic.topicName = dto.topic_name.trim();
    if (dto.description !== undefined) {
      topic.description = dto.description.trim() || null;
    }
    if (dto.is_locked !== undefined) topic.isLocked = dto.is_locked;
    if (dto.display_order !== undefined) topic.displayOrder = dto.display_order;
    return this.topics.save(topic);
  }

  async deleteTopic(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.assertTopicManager(id, actor);
    const topic = await this.topics.findOne({
      where: { id },
      relations: { lecture: true, questions: true },
    });
    if (!topic) throw new NotFoundException('Topic not found');
    if (topic.lecture.isPublished) {
      throw new ConflictException('Unpublish the lecture before deleting its topics');
    }
    if (topic.questions.length > 0) {
      throw new ConflictException('Topic cannot be deleted while questions reference it');
    }
    await this.removeProtected(() => this.topics.remove(topic));
  }

  async createResource(
    lectureId: string,
    dto: CreateResourceDto,
    actor: AuthenticatedUser,
  ): Promise<Resource> {
    await this.assertLectureManager(lectureId, actor);
    const lecture = await this.requireLecture(lectureId);
    const maximumFileSize = this.config.get<number>('MAX_FILE_SIZE', 52_428_800);
    if (dto.file_size !== undefined && dto.file_size > maximumFileSize) {
      throw new ConflictException('Resource exceeds the configured maximum file size');
    }
    if (lecture.isPublished) {
      throw new ConflictException('Unpublish the lecture before changing its resources');
    }
    return this.resources.save(this.resources.create({
      lectureId,
      resourceName: dto.resource_name.trim(),
      resourceType: dto.resource_type,
      uploadStatus: UploadStatus.UPLOADED,
      fileUrl: dto.file_url,
      fileSize: dto.file_size !== undefined ? String(dto.file_size) : null,
      storageKey: null,
      originalFilename: null,
      mimeType: null,
      checksumSha256: null,
      description: dto.description?.trim() || null,
    }));
  }

  async listResources(lectureId: string, role: UserRole): Promise<Resource[]> {
    await this.getLecture(lectureId, role);
    return this.resources.find({
      where: { lectureId },
      order: { createdAt: 'ASC' },
    });
  }

  async updateResource(id: string, dto: UpdateResourceDto, actor: AuthenticatedUser): Promise<Resource> {
    await this.assertResourceManager(id, actor);
    const resource = await this.resources.findOne({ where: { id }, relations: { lecture: true } });
    if (!resource) throw new NotFoundException('Resource not found');
    if (resource.lecture.isPublished) throw new ConflictException('Return the lecture to draft before editing its resources');
    resource.resourceName = dto.resource_name.trim();
    if (dto.description !== undefined) resource.description = dto.description?.trim() || null;
    return this.resources.save(resource);
  }

  async deleteResource(id: string, actor: AuthenticatedUser): Promise<void> {
    await this.assertResourceManager(id, actor);
    const resource = await this.resources.findOne({
      where: { id },
      relations: { lecture: true },
    });
    if (!resource) throw new NotFoundException('Resource not found');
    if (resource.lecture.isPublished) {
      throw new ConflictException('Unpublish the lecture before deleting its resources');
    }
    await this.removeProtected(() => this.resources.remove(resource));
    await this.resourceStorage.remove(resource.storageKey);
  }

  async uploadResource(
    lectureId: string,
    dto: UploadResourceDto,
    file: UploadedResourceFile | undefined,
    actor: AuthenticatedUser,
  ): Promise<Resource> {
    await this.assertLectureManager(lectureId, actor);
    const lecture = await this.requireLecture(lectureId);
    if (lecture.isPublished) {
      throw new ConflictException('Unpublish the lecture before changing its resources');
    }
    const id = randomUUID();
    const stored = await this.resourceStorage.store(id, dto.resource_type, file);
    try {
      return await this.resources.save(this.resources.create({
        id,
        lectureId,
        resourceName: dto.resource_name.trim(),
        resourceType: dto.resource_type,
        uploadStatus: UploadStatus.COMPLETED,
        fileUrl: `/api/v1/academic/resources/${id}/file`,
        fileSize: String(stored.size),
        storageKey: stored.storageKey,
        originalFilename: stored.originalFilename,
        mimeType: stored.mimeType,
        checksumSha256: stored.checksum,
        description: dto.description?.trim() || null,
      }));
    } catch (error) {
      await this.resourceStorage.remove(stored.storageKey);
      throw error;
    }
  }

  async openResourceFile(id: string, role: UserRole) {
    const resource = await this.resources.findOne({
      where: { id },
      relations: { lecture: true },
    });
    if (!resource) throw new NotFoundException('Resource not found');
    await this.getLecture(resource.lectureId, role);
    if (!resource.storageKey || !resource.mimeType || !resource.originalFilename) {
      throw new NotFoundException('This resource has no managed file');
    }
    return {
      stream: await this.resourceStorage.open(resource.storageKey),
      mimeType: resource.mimeType,
      filename: resource.originalFilename,
      size: resource.fileSize,
      checksum: resource.checksumSha256,
    };
  }

  async listCourseInstructors(courseId: string): Promise<CourseInstructor[]> {
    await this.requireCourse(courseId);
    return this.courseInstructors.find({
      where: { courseId },
      relations: { instructor: { user: true } },
      order: { assignedAt: 'ASC' },
    });
  }

  async assignCourseInstructor(courseId: string, instructorId: string): Promise<CourseInstructor> {
    await this.requireCourse(courseId);
    const instructor = await this.dataSource.getRepository(Instructor).findOne({
      where: { userId: instructorId },
    });
    if (!instructor) throw new NotFoundException('Instructor not found');
    const existing = await this.courseInstructors.findOne({
      where: { courseId, instructorId },
    });
    return existing ?? this.courseInstructors.save(
      this.courseInstructors.create({ courseId, instructorId }),
    );
  }

  async removeCourseInstructor(courseId: string, instructorId: string): Promise<void> {
    const assignment = await this.courseInstructors.findOne({
      where: { courseId, instructorId },
    });
    if (!assignment) throw new NotFoundException('Course instructor assignment not found');
    await this.courseInstructors.remove(assignment);
  }

  private async accessibleWeekIds(studentId:string,courseId:string):Promise<string[]> {
    return this.bundleAccess.getAccessibleWeekIds(courseId, studentId);
  }

  private async assertCourseManager(courseId: string, actor: AuthenticatedUser): Promise<void> {
    if (actor.role === UserRole.SYSTEM_ADMIN) return;
    if (
      actor.role === UserRole.INSTRUCTOR &&
      (await this.dataSource.query(`SELECT 1 FROM courses course WHERE course.id = $1 AND (EXISTS (SELECT 1 FROM course_instructors assignment WHERE assignment.course_id = course.id AND assignment.instructor_id = $2) OR EXISTS (SELECT 1 FROM bundle_courses instructor_course JOIN bundle_instructors instructor_bundle ON instructor_bundle.bundle_id = instructor_course.bundle_id WHERE instructor_course.course_id = course.id AND instructor_bundle.instructor_id = $2))`, [courseId, actor.userId])).length > 0
    ) return;
    throw new ForbiddenException('You are not assigned to manage this course');
  }

  private async assertWeekManager(weekId: string, actor: AuthenticatedUser): Promise<void> {
    const week = await this.requireWeek(weekId);
    await this.assertCourseManager(week.courseId, actor);
  }

  private async assertLectureManager(lectureId: string, actor: AuthenticatedUser): Promise<void> {
    const lecture = await this.lectures.findOne({
      where: { id: lectureId },
      relations: { week: true },
    });
    if (!lecture) throw new NotFoundException('Lecture not found');
    await this.assertCourseManager(lecture.week.courseId, actor);
  }

  private async assertTopicManager(topicId: string, actor: AuthenticatedUser): Promise<void> {
    const topic = await this.topics.findOne({
      where: { id: topicId },
      relations: { lecture: { week: true } },
    });
    if (!topic) throw new NotFoundException('Topic not found');
    await this.assertCourseManager(topic.lecture.week.courseId, actor);
  }

  private async assertResourceManager(resourceId: string, actor: AuthenticatedUser): Promise<void> {
    const resource = await this.resources.findOne({
      where: { id: resourceId },
      relations: { lecture: { week: true } },
    });
    if (!resource) throw new NotFoundException('Resource not found');
    await this.assertCourseManager(resource.lecture.week.courseId, actor);
  }

  private async requireSemester(id: string): Promise<Semester> {
    const entity = await this.semesters.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('Semester not found');
    return entity;
  }

  private async requireCourse(id: string): Promise<Course> {
    const entity = await this.courses.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('Course not found');
    return entity;
  }

  private async requireWeek(id: string): Promise<Week> {
    const entity = await this.weeks.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('Week not found');
    return entity;
  }

  private async requireLecture(id: string): Promise<Lecture> {
    const entity = await this.lectures.findOne({ where: { id } });
    if (!entity) throw new NotFoundException('Lecture not found');
    return entity;
  }

  private normalizeSlug(value: string): string {
    return value.trim().toLowerCase();
  }

  private async removeProtected(operation: () => Promise<unknown>): Promise<void> {
    try {
      await operation();
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & { driverError?: { code?: string } })
          .driverError?.code === '23503'
      ) {
        throw new ConflictException('Academic record is referenced by another workflow');
      }
      throw error;
    }
  }

  private async saveUnique<T>(
    operation: () => Promise<T>,
    message: string,
  ): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & { driverError?: { code?: string } })
          .driverError?.code === '23505'
      ) {
        throw new ConflictException(message);
      }
      throw error;
    }
  }
}
