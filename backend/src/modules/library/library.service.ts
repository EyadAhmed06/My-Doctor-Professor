import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import type { AddVideoDto } from './library.dto';
import { youtubeId, YoutubeService } from './youtube.service';

type Actor = Pick<AuthenticatedUser, 'userId' | 'role'>;
type LectureRow = {
  id: string;
  title: string;
  lecture_number: number;
  week_number: number;
  week_title: string | null;
  course_id: string;
  course_name: string;
  video_count: number;
};
const MAX_VIDEOS = 30;

const LECTURES = `
  FROM lectures l
  JOIN weeks w ON w.id=l.week_id AND w.archived_at IS NULL
  JOIN courses c ON c.id=w.course_id`;
/**
 * The library is free for every student, with or without a bundle: YouTube does
 * not allow charging for its videos. It only opens what is already published.
 */
const OPEN = `c.is_active AND l.is_published AND NOT l.is_locked AND NOT w.is_locked`;
/** An instructor manages the same courses here as everywhere else on the site. */
const MANAGED = `(EXISTS (SELECT 1 FROM course_instructors a WHERE a.course_id=c.id AND a.instructor_id=$1)
  OR EXISTS (SELECT 1 FROM bundle_courses bc JOIN bundle_instructors bi ON bi.bundle_id=bc.bundle_id
             WHERE bc.course_id=c.id AND bi.instructor_id=$1))`;

@Injectable()
export class LibraryService {
  constructor(
    private readonly db: DataSource,
    private readonly youtube: YoutubeService,
  ) {}

  /** Students see the link once there is something to watch. */
  async access(actor: Actor) {
    if (actor.role !== UserRole.STUDENT) return { enabled: true };
    const rows = await this.db.query<unknown[]>(
      `SELECT 1 ${LECTURES} JOIN library_videos v ON v.lecture_id=l.id
       WHERE ${OPEN} LIMIT 1`,
    );
    return { enabled: rows.length > 0 };
  }

  private scope(actor: Actor): { where: string; values: string[] } {
    if (actor.role === UserRole.SYSTEM_ADMIN)
      return { where: 'c.is_active', values: [] };
    if (actor.role === UserRole.INSTRUCTOR)
      return { where: `c.is_active AND ${MANAGED}`, values: [actor.userId] };
    return {
      where: `${OPEN} AND EXISTS (SELECT 1 FROM library_videos x WHERE x.lecture_id=l.id)`,
      values: [],
    };
  }

  /** Students get lectures that have videos; staff get every lecture they manage. */
  async list(actor: Actor) {
    const { where, values } = this.scope(actor);
    const rows = await this.db.query<LectureRow[]>(
      `SELECT l.id, l.title, l.lecture_number, w.week_number, w.title AS week_title,
              c.id AS course_id, c.course_name,
              (SELECT count(*) FROM library_videos v WHERE v.lecture_id=l.id)::int AS video_count
       ${LECTURES} WHERE ${where}
       ORDER BY c.display_order, c.course_name, c.id, w.display_order, w.week_number,
                l.display_order, l.lecture_number, l.id`,
      values,
    );
    const courses = new Map<
      string,
      { id: string; name: string; lectures: Omit<LectureRow, 'course_name'>[] }
    >();
    for (const { course_name, ...lecture } of rows) {
      const course = courses.get(lecture.course_id) ?? {
        id: lecture.course_id,
        name: course_name,
        lectures: [],
      };
      course.lectures.push(lecture);
      courses.set(course.id, course);
    }
    return {
      can_edit: actor.role !== UserRole.STUDENT,
      courses: [...courses.values()],
    };
  }

  async lecture(actor: Actor, id: string) {
    const student = actor.role === UserRole.STUDENT;
    const [lecture] = await this.db.query<Omit<LectureRow, 'video_count'>[]>(
      `SELECT l.id, l.title, l.lecture_number, w.week_number, w.title AS week_title,
              c.id AS course_id, c.course_name
       ${LECTURES} WHERE l.id=$1${student ? ` AND ${OPEN}` : ''}`,
      [id],
    );
    if (!lecture) throw new NotFoundException('Lecture not found');
    const videos = await this.db.query<unknown[]>(
      `SELECT id, youtube_id, title, channel FROM library_videos
       WHERE lecture_id=$1 ORDER BY created_at, id`,
      [id],
    );
    return { ...lecture, can_edit: await this.manages(actor, id), videos };
  }

  private async manages(actor: Actor, lectureId: string) {
    if (actor.role === UserRole.SYSTEM_ADMIN) return true;
    if (actor.role !== UserRole.INSTRUCTOR) return false;
    const rows = await this.db.query<unknown[]>(
      `SELECT 1 ${LECTURES} WHERE ${MANAGED} AND l.id=$2`,
      [actor.userId, lectureId],
    );
    return rows.length > 0;
  }

  private async assertManager(actor: Actor, lectureId: string) {
    const rows = await this.db.query<unknown[]>(
      `SELECT 1 FROM lectures WHERE id=$1`,
      [lectureId],
    );
    if (!rows.length) throw new NotFoundException('Lecture not found');
    if (!(await this.manages(actor, lectureId)))
      throw new ForbiddenException(
        'You are not assigned to manage this course',
      );
  }

  async add(actor: Actor, lectureId: string, dto: AddVideoDto) {
    await this.assertManager(actor, lectureId);
    const id = youtubeId(dto.url);
    if (!id)
      throw new BadRequestException('Paste the link of one YouTube video');
    const found = await this.youtube.look(id);
    if (found.status === 'MISSING')
      throw new UnprocessableEntityException(
        'This video was not found on YouTube',
      );
    if (found.status === 'NOT_ALLOWED')
      throw new UnprocessableEntityException(
        'This video is private, or its owner does not allow it on other sites',
      );
    if (found.status === 'NO_ANSWER' && !dto.title)
      throw new UnprocessableEntityException(
        'YouTube did not answer. Write the title yourself and try again',
      );
    const title = found.status === 'OK' ? found.title : dto.title;
    const channel = found.status === 'OK' ? found.channel : null;
    return this.db.transaction(async (manager) => {
      // One at a time per lecture, so two people cannot pass the limit together.
      await manager.query(`SELECT 1 FROM lectures WHERE id=$1 FOR UPDATE`, [
        lectureId,
      ]);
      const [{ count }] = await manager.query<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM library_videos WHERE lecture_id=$1`,
        [lectureId],
      );
      if (count >= MAX_VIDEOS)
        throw new ConflictException(
          `A lecture can have up to ${MAX_VIDEOS} videos`,
        );
      const [video] = await manager.query<{ id: string }[]>(
        `INSERT INTO library_videos(lecture_id,youtube_id,title,channel,added_by)
         VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING
         RETURNING id, youtube_id, title, channel`,
        [lectureId, id, title, channel, actor.userId],
      );
      if (!video)
        throw new ConflictException('This video is already on this lecture');
      return video;
    });
  }

  async remove(actor: Actor, videoId: string) {
    const [video] = await this.db.query<{ lecture_id: string }[]>(
      `SELECT lecture_id FROM library_videos WHERE id=$1`,
      [videoId],
    );
    if (!video) throw new NotFoundException('Video not found');
    await this.assertManager(actor, video.lecture_id);
    await this.db.query(`DELETE FROM library_videos WHERE id=$1`, [videoId]);
  }
}
