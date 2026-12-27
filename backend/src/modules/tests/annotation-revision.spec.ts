import { ConflictException } from '@nestjs/common';
import { AssessmentAttemptService } from './assessment-attempt.service';
import { TestAttemptStatus } from '../../common/entities/test-attempt.entity';

// The PostgreSQL driver answers UPDATE ... RETURNING with [rows, count], not rows.
describe('Saving exam annotations', () => {
  const actor = { userId: 'student' } as never;
  function build(answer: unknown) {
    const manager = {
      findOne: async () => ({ studentId: 'student', status: TestAttemptStatus.IN_PROGRESS }),
      query: async (sql: string) => sql.startsWith('UPDATE') ? answer : [],
    };
    const service = Object.create(AssessmentAttemptService.prototype) as AssessmentAttemptService;
    Object.assign(service, { dataSource: { transaction: async (run: (value: unknown) => unknown) => run(manager) } });
    return service;
  }

  it('returns the new revision, so the next save in the same exam is accepted', async () => {
    await expect(build([[{ revision: 4 }], 1]).putAnnotations('attempt', {}, 3, actor)).resolves.toEqual({ revision: 4 });
  });

  it('reports a conflict instead of claiming an outdated save was stored', async () => {
    await expect(build([[], 0]).putAnnotations('attempt', {}, 1, actor)).rejects.toBeInstanceOf(ConflictException);
  });
});
