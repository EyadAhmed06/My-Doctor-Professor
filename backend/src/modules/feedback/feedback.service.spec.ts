import { BadRequestException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FeedbackService } from './feedback.service';
import { FeedbackAttachmentStorageService } from './feedback-attachment-storage.service';
import {
  CreateFeedbackDto,
  FeedbackArea,
  FeedbackKind,
  FeedbackChannel,
} from './feedback.dto';
import { UserRole } from '../users/entities/user.entity';
import type { UploadedResourceFile } from '../academic/resource-storage.service';

const actor = {
  userId: '11111111-1111-4111-8111-111111111111',
  sessionId: 'session',
  email: 'test@example.test',
  role: UserRole.STUDENT,
};
const dto: CreateFeedbackDto = {
  client_id: '22222222-2222-4222-8222-222222222222',
  channel: FeedbackChannel.FEEDBACK,
  kind: FeedbackKind.BUG,
  area: FeedbackArea.GENERAL,
  title: 'A test issue',
  description: 'An actual issue description.',
};
describe('Feedback upload request boundaries', () => {
  const transaction = jest.fn(),
    db = { transaction } as unknown as DataSource;
  const service = new FeedbackService(
    db,
    {} as FeedbackAttachmentStorageService,
  );
  beforeEach(() => transaction.mockClear());
  it.each([
    'file',
    null,
    { length: 1 },
    [null],
    [{ originalname: 'x', mimetype: 'image/png', size: 1, buffer: 'x' }],
    [
      {
        originalname: 'x',
        mimetype: ['image/png'],
        size: 1,
        buffer: Buffer.from('x'),
      },
    ],
    [
      {
        originalname: 'x',
        mimetype: 'image/png',
        size: '1',
        buffer: Buffer.from('x'),
      },
    ],
  ])(
    'rejects malformed file containers/metadata before a database write: %p',
    async (value) => {
      await expect(
        service.create(actor, dto, value as unknown as UploadedResourceFile[]),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(transaction).not.toHaveBeenCalled();
    },
  );
});
