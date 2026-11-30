import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { AcademicService } from './academic.service';
import { UserRole } from '../users/entities/user.entity';

describe('resource metadata updates', () => {
  const actor = { userId: 'teacher', role: UserRole.INSTRUCTOR };
  const dto = { resource_name: '  Revised title  ' };
  function setup(published = false) {
    const record = { resourceName: 'Original', description: 'Keep this', storageKey: 'original-file', lecture: { isPublished: published } };
    const context = {
      assertResourceManager: jest.fn().mockResolvedValue(undefined),
      resources: { findOne: jest.fn().mockResolvedValue(record), save: jest.fn().mockImplementation(async value => value) },
    };
    return { context, update: () => AcademicService.prototype.updateResource.call(context as never, 'resource', dto, actor as never) };
  }
  it('edits the name without replacing the file or an omitted description', async () => {
    const { update } = setup();
    await expect(update()).resolves.toMatchObject({ resourceName: 'Revised title', description: 'Keep this', storageKey: 'original-file' });
  });
  it('rejects edits to published lecture files', async () => {
    const { context, update } = setup(true);
    await expect(update()).rejects.toThrow(ConflictException);
    expect(context.resources.save).not.toHaveBeenCalled();
  });
  it('requires management access and handles missing records', async () => {
    const { context, update } = setup();
    context.assertResourceManager.mockRejectedValueOnce(new ForbiddenException());
    await expect(update()).rejects.toThrow(ForbiddenException);
    expect(context.resources.findOne).not.toHaveBeenCalled();
    context.resources.findOne.mockResolvedValueOnce(null);
    await expect(update()).rejects.toThrow(NotFoundException);
  });
});
