import { Controller, Get, Param, ParseUUIDPipe, UseGuards } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { QuestionType } from '../../common/entities/question.entity';
import { isSupportedMcqOptionCount } from '../../common/mcq-option-policy';
import { TestAttempt, TestAttemptStatus, TestMode } from '../../common/entities/test-attempt.entity';
import { TestQuestion } from '../../common/entities/test-question.entity';
import { TestType } from '../../common/entities/test.entity';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { DeniedRoles } from '../auth/decorators/denied-roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import { TestsService } from './tests.service';

const uuid = new ParseUUIDPipe({ version: '4' });
const FINAL_QUESTION_COUNT = 200;

@Controller('test-launch')
@UseGuards(JwtAuthGuard, RolesGuard)
@DeniedRoles(UserRole.SYSTEM_ADMIN)
export class TestLaunchController {
  constructor(
    private readonly tests: TestsService,
    @InjectRepository(TestQuestion) private readonly testQuestions: Repository<TestQuestion>,
    @InjectRepository(TestAttempt) private readonly attempts: Repository<TestAttempt>,
  ) {}

  /** Every session this student finished, newest first, so an old one can be reviewed again. */
  @Get('results')
  async getResults(@CurrentUser() actor: AuthenticatedUser) {
    const data = await this.attempts.query<{
      attempt_id: string;
      test_id: string;
      test_mode: TestMode;
      finished_at: Date;
      correct: number;
      total: number;
    }[]>(
      `SELECT attempt.id AS attempt_id, attempt.test_id, attempt.test_mode,
              COALESCE(attempt.submitted_at, attempt.created_at) AS finished_at,
              (SELECT COUNT(*)::int FROM student_answers answer
               JOIN questions question ON question.id = answer.question_id
               WHERE answer.attempt_id = attempt.id AND question.question_type = 'MCQ'
                 AND answer.is_correct = TRUE) AS correct,
              (SELECT COUNT(*)::int FROM test_questions item
               JOIN questions question ON question.id = item.question_id
               WHERE item.test_id = attempt.test_id AND question.question_type = 'MCQ') AS total
       FROM test_attempts attempt
       WHERE attempt.student_id = $1 AND attempt.status IN ('SUBMITTED', 'EXPIRED')
       ORDER BY finished_at DESC, attempt.id
       LIMIT 500`,
      [actor.userId],
    );
    return { data };
  }

  @Get(':testId')
  async getLaunchConfig(
    @Param('testId', uuid) testId: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    const test = await this.tests.getOne(testId, actor);
    const [assignments, activeAttempt] = await Promise.all([
      this.testQuestions.find({
        where: { testId },
        relations: { question: { options: true } },
        order: { displayOrder: 'ASC' },
      }),
      actor.role === UserRole.STUDENT
        ? this.attempts.findOne({
            where: { testId, studentId: actor.userId, status: TestAttemptStatus.IN_PROGRESS },
            order: { createdAt: 'DESC' },
          })
        : Promise.resolve(null),
    ]);
    const questionCount = assignments.length;
    const mcqs = assignments.filter((item) => item.question.questionType === QuestionType.MCQ);
    const mcqCount = mcqs.length;
    const malformedMcqs = mcqs.filter((item) =>
      !isSupportedMcqOptionCount(item.question.options.length)
      || item.question.options.filter((option) => option.isCorrect).length !== 1,
    );
    const isFinal = test.testType === TestType.COURSE || /\bfinal\b/i.test(test.title);
    const isPractice = test.testType === TestType.CUSTOM && !isFinal;
    const issues: string[] = [];

    if (questionCount === 0) issues.push('This assessment has no questions yet.');
    if (malformedMcqs.length) {
      issues.push(`${malformedMcqs.length} MCQ question(s) are malformed. Every MCQ must have four or five options and exactly one correct answer.`);
    }
    if (isFinal && questionCount !== FINAL_QUESTION_COUNT) {
      issues.push(`Final exams require exactly ${FINAL_QUESTION_COUNT} questions; ${questionCount} are currently configured.`);
    }
    if (isFinal && mcqCount !== FINAL_QUESTION_COUNT) {
      issues.push(`Final exams require ${FINAL_QUESTION_COUNT} MCQs; ${mcqCount} configured questions are MCQs.`);
    }
    if (isPractice && mcqCount !== questionCount) {
      issues.push('Curriculum practice must contain only MCQs.');
    }
    if (!isFinal && !isPractice && mcqCount !== questionCount) {
      issues.push(`${questionCount - mcqCount} non-MCQ question${questionCount - mcqCount === 1 ? '' : 's'} are included by the instructor.`);
    }

    const structurallyReady = questionCount > 0
      && malformedMcqs.length === 0
      && (!isFinal || (questionCount === FINAL_QUESTION_COUNT && mcqCount === FINAL_QUESTION_COUNT))
      && (!isPractice || mcqCount === questionCount);

    return {
      test,
      question_count: questionCount,
      mcq_count: mcqCount,
      malformed_mcq_count: malformedMcqs.length,
      is_final: isFinal,
      required_question_count: isFinal ? FINAL_QUESTION_COUNT : questionCount,
      timed_available: Boolean(test.durationMinutes),
      launch_ready: malformedMcqs.length === 0 && (Boolean(activeAttempt) || structurallyReady),
      active_attempt: activeAttempt ? {
        id: activeAttempt.id,
        test_mode: activeAttempt.testMode,
        started_at: activeAttempt.startedAt,
      } : null,
      issues,
    };
  }
}
