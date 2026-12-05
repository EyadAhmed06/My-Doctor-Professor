import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { NotFoundException } from '@nestjs/common';
import { McqPracticeService } from './mcq-practice.service';
import { RenamePracticeDto, GeneratePracticeTestDto } from './dtos/tests.dto';
import { Test, TestType } from '../../common/entities/test.entity';
import { TestMode } from '../../common/entities/test-attempt.entity';
import { UserRole } from '../users/entities/user.entity';

const actor = { userId: 'student-1', role: UserRole.STUDENT, email: 'student@example.test', sessionId: 'session-1' };

function setup(record: Partial<Test> | null) {
  const repository = { findOne: jest.fn().mockResolvedValue(record), save: jest.fn().mockImplementation(value => value) };
  const dataSource = { getRepository: jest.fn().mockReturnValue(repository) };
  const service = new McqPracticeService({} as never, {} as never, {} as never, dataSource as never, {} as never);
  return { repository, service };
}

describe('Personal practice naming', () => {
  it('only renames a CUSTOM test owned by the current student', async () => {
    const { repository, service } = setup({ id: 'practice-1', title: 'Old' });
    await expect(service.rename('practice-1', '  Fractures revision  ', actor)).resolves.toMatchObject({ title: 'Fractures revision' });
    expect(repository.findOne).toHaveBeenCalledWith({ where: { id: 'practice-1', createdBy: actor.userId, testType: TestType.CUSTOM } });
  });

  it('does not save when the practice belongs to someone else or is an instructor exam', async () => {
    const { repository, service } = setup(null);
    await expect(service.rename('other-practice', 'New name', actor)).rejects.toBeInstanceOf(NotFoundException);
    expect(repository.save).not.toHaveBeenCalled();
  });

  it.each(['', '   ', 'x'.repeat(161)])('rejects an invalid saved name: %s', async title => {
    const dto = plainToInstance(RenamePracticeDto, { title });
    expect((await validate(dto)).some(error => error.property === 'title')).toBe(true);
  });

  it('trims valid names and accepts multilingual text', async () => {
    const dto = plainToInstance(RenamePracticeDto, { title: '  مراجعة العظام · Week 3  ' });
    expect(dto.title).toBe('مراجعة العظام · Week 3');
    expect(await validate(dto)).toHaveLength(0);
  });

  it('includes a supplied name in the generation fingerprint without changing legacy unnamed retries', () => {
    const { service } = setup(null);
    const fingerprint = (dto: GeneratePracticeTestDto) => (service as unknown as { generationFingerprint(dto: GeneratePracticeTestDto): string }).generationFingerprint(dto);
    const dto = { bundle_id: 'bundle', lecture_ids: ['lecture'], question_count: 25, test_mode: TestMode.TUTOR };
    expect(fingerprint(dto)).toBe(fingerprint({ ...dto, title: '  ' }));
    expect(fingerprint({ ...dto, title: 'Revision A' })).not.toBe(fingerprint({ ...dto, title: 'Revision B' }));
  });
});
