import { randomBytes, randomUUID } from 'crypto';
import { mkdtemp, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { FeedbackAttachmentStorageService } from '../src/modules/feedback/feedback-attachment-storage.service';
import { FeedbackService } from '../src/modules/feedback/feedback.service';
import { ResourceStorageService } from '../src/modules/academic/resource-storage.service';
import {
  CreateFeedbackDto,
  FeedbackArea,
  FeedbackChannel,
  FeedbackKind,
  FeedbackStatus,
  GuestSupportDto,
  SupportCategory,
  SupportImpact,
} from '../src/modules/feedback/feedback.dto';
import { UserRole } from '../src/modules/users/entities/user.entity';
import type { AuthenticatedUser } from '../src/modules/auth/strategies/jwt.strategy';

// Real PostgreSQL: the CI DB job applies the migration ledger before this suite.
describe('Private feedback and signed-out support', () => {
  let db: DataSource, service: FeedbackService, root: string;
  let student: AuthenticatedUser,
    other: AuthenticatedUser,
    admin: AuthenticatedUser;
  const ids: string[] = [];
  const files = () => [
    {
      originalname: 'screen.png',
      mimetype: 'image/png',
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]),
      size: 9,
    },
  ];
  const input = (): CreateFeedbackDto => ({
    client_id: randomUUID(),
    channel: FeedbackChannel.FEEDBACK,
    kind: FeedbackKind.IMPROVEMENT,
    area: FeedbackArea.UI_UX,
    title: 'Make lecture selection clearer',
    description: 'Week selection is difficult on my small phone.',
  });
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'mdp-feedback-test-'));
    db = new DataSource({
      type: 'postgres',
      host: process.env.DB_HOST || 'localhost',
      port: Number(process.env.DB_PORT || 5432),
      username: process.env.DB_USERNAME || 'postgres',
      password: process.env.DB_PASSWORD || 'postgres',
      database: process.env.DB_NAME || 'my_doctor_professor',
    });
    await db.initialize();
    const storage = new ResourceStorageService(
      new ConfigService({ FILE_UPLOAD_PATH: root }),
    );
    await storage.onModuleInit();
    const privateStorage = new FeedbackAttachmentStorageService(
      new ConfigService({
        FILE_UPLOAD_PATH: root,
        EMAIL_OUTBOX_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
      }),
      storage,
    );
    await privateStorage.onModuleInit();
    service = new FeedbackService(db, privateStorage);
    async function actor(role: UserRole): Promise<AuthenticatedUser> {
      const id = randomUUID();
      ids.push(id);
      await db.query(
        `INSERT INTO users(id,full_name,email,password_hash,phone_number,role,status,email_verified,forensic_code) VALUES($1,$2,$3,'test-only',$4,$5,'ACTIVE',true,$6)`,
        [
          id,
          `Feedback ${role}`,
          `${id}@example.test`,
          `+${Date.now()}${ids.length}`,
          role,
          randomBytes(3).toString('hex'),
        ],
      );
      return {
        userId: id,
        sessionId: randomUUID(),
        email: `${id}@example.test`,
        role,
      };
    }
    student = await actor(UserRole.STUDENT);
    other = await actor(UserRole.STUDENT);
    admin = await actor(UserRole.SYSTEM_ADMIN);
  });
  afterAll(async () => {
    if (db?.isInitialized) {
      await db.query('DELETE FROM users WHERE id=ANY($1::uuid[])', [ids]);
      await service.cleanupFiles();
      await db.destroy();
    }
    if (root) await rm(root, { recursive: true, force: true });
  });
  it('keeps tickets, conversations and attachments private and replays creates once', async () => {
    const dto = input();
    const ticket = await service.create(student, dto, files());
    expect(await service.create(student, dto, files())).toMatchObject({
      id: ticket.id,
    });
    expect(ticket.attachments).toHaveLength(1);
    const opened = await service.openAttachment(
      student,
      ticket.id,
      ticket.attachments[0].id,
    );
    const plaintext: Buffer[] = [];
    for await (const chunk of opened.stream) plaintext.push(chunk as Buffer);
    expect(Buffer.concat(plaintext)).toEqual(files()[0].buffer);
    expect(ticket).not.toHaveProperty('guest_key_hash');
    expect(ticket.attachments[0]).not.toHaveProperty('storage_key');
    await expect(service.get(other, ticket.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(service.messages(other, ticket.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(
      service.openAttachment(other, ticket.id, ticket.attachments[0].id),
    ).rejects.toBeInstanceOf(NotFoundException);
    const listed = await service.list(other, { page: 1, limit: 20 });
    expect(JSON.stringify(listed)).not.toContain(ticket.id);
    const reply = {
      client_id: randomUUID(),
      body: 'We are looking into the mobile layout.',
      status: FeedbackStatus.IN_REVIEW,
    };
    await service.reply(admin, ticket.id, reply, []);
    const result = await service.reply(admin, ticket.id, reply, []);
    expect(
      result.messages.filter((message) => message.kind === 'COMMENT'),
    ).toHaveLength(1);
    await expect(
      service.status(student, ticket.id, {
        status: FeedbackStatus.PLANNED,
        version: result.version,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.edit(student, ticket.id, { ...dto, version: ticket.version }),
    ).rejects.toBeInstanceOf(ConflictException);
    const seen = await service.get(student, ticket.id);
    await expect(
      service.assign(student, ticket.id, {
        assigned_to: student.userId,
        version: seen.version,
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const assigned = await service.assign(admin, ticket.id, {
      assigned_to: admin.userId,
      version: seen.version,
    });
    expect(assigned.assigned_to).toBe(admin.userId);
    await service.remove(student, ticket.id);
    await expect(service.get(admin, ticket.id)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(
      await db.query('SELECT * FROM feedback_attachments WHERE request_id=$1', [
        ticket.id,
      ]),
    ).toHaveLength(0);
  });
  it('does not accept disguised executables and rolls back a failed upload', async () => {
    const dto = input();
    const bad = [
      {
        ...files()[0],
        buffer: Buffer.from('<script>bad</script>'),
        size: Buffer.byteLength('<script>bad</script>'),
      },
    ];
    await expect(service.create(student, dto, bad)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(
      await db.query('SELECT id FROM feedback_requests WHERE client_id=$1', [
        dto.client_id,
      ]),
    ).toHaveLength(0);
  });
  it('uses a scoped expiring tracking capability without linking a claimed email to an account', async () => {
    const key = randomBytes(32).toString('base64url');
    const dto: GuestSupportDto = {
      ...input(),
      channel: FeedbackChannel.SUPPORT,
      category: SupportCategory.PAYMENT_ACCESS,
      impact: SupportImpact.BLOCKED,
      contact_name: 'Locked out student',
      contact_email: student.email,
      title: 'I paid but cannot access my course',
    };
    const ticket = await service.createGuest(dto, key, files());
    try {
      expect(ticket.owner_id).toBeNull();
      expect(ticket).not.toHaveProperty('guest_key_hash');
      expect(await service.createGuest(dto, key, [])).toMatchObject({
        id: ticket.id,
      });
      await expect(
        service.createGuest(dto, randomBytes(32).toString('base64url'), []),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.guestActor(ticket.id, undefined),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.guestActor(ticket.id, randomBytes(32).toString('base64url')),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.get(student, ticket.id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      const visitor = await service.guestActor(ticket.id, key);
      const otherTicket = await service.create(other, input(), []);
      await expect(service.get(visitor, otherTicket.id)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      await expect(
        service.status(admin, ticket.id, {
          status: FeedbackStatus.PLANNED,
          version: ticket.version,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      const answered = await service.reply(
        admin,
        ticket.id,
        {
          client_id: randomUUID(),
          body: 'We checked the payment. Please try again.',
          status: FeedbackStatus.RESOLVED,
        },
        [],
      );
      expect(answered.resolution_confirmed_at).toBeNull();
      const confirmed = await service.status(visitor, ticket.id, {
        status: FeedbackStatus.CLOSED,
        version: answered.version,
      });
      expect(confirmed.resolution_confirmed_at).toBeTruthy();
      const reopened = await service.reply(
        visitor,
        ticket.id,
        { client_id: randomUUID(), body: 'The course is still locked.' },
        [],
      );
      expect(reopened.status).toBe(FeedbackStatus.OPEN);
      expect(reopened.resolution_confirmed_at).toBeNull();
      expect(
        reopened.messages.some((message) => message.author_role === 'GUEST'),
      ).toBe(true);
      await db.query(
        "UPDATE feedback_requests SET guest_expires_at=clock_timestamp()-interval '1 second' WHERE id=$1",
        [ticket.id],
      );
      await expect(service.guestActor(ticket.id, key)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    } finally {
      await service.remove(admin, ticket.id);
    }
  });
  it('queues attachment cleanup when account deletion cascades to feedback', async () => {
    const ticket = await service.create(other, input(), files());
    await db.query('DELETE FROM users WHERE id=$1', [other.userId]);
    const queued = (await db.query(
      'SELECT storage_key FROM feedback_file_cleanup',
    )) as Array<{ storage_key: string }>;
    expect(queued.length).toBeGreaterThan(0);
    await service.cleanupFiles();
    expect(
      await db.query('SELECT id FROM feedback_requests WHERE id=$1', [
        ticket.id,
      ]),
    ).toHaveLength(0);
    expect(
      await db.query(
        'SELECT storage_key FROM feedback_file_cleanup WHERE storage_key=ANY($1::text[])',
        [queued.map((file) => file.storage_key)],
      ),
    ).toHaveLength(0);
  });
});
