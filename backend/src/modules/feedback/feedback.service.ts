import { AWAITING_ADMIN_SQL } from '../admin/admin-insights.sql';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import { DataSource, EntityManager } from 'typeorm';
import { ResourceType } from '../../common/entities/resource.entity';
import { UploadedResourceFile } from '../academic/resource-storage.service';
import { FeedbackAttachmentStorageService } from './feedback-attachment-storage.service';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import {
  CreateFeedbackDto,
  EditFeedbackDto,
  EditFeedbackMessageDto,
  FeedbackQueryDto,
  FeedbackReplyDto,
  FeedbackStatus,
  FeedbackStatusDto,
  FeedbackChannel,
  GuestSupportDto,
  FeedbackAssignmentDto,
} from './feedback.dto';

export type FeedbackActor =
  AuthenticatedUser | { userId: null; role: 'GUEST'; requestId: string };
type Ticket = {
  id: string;
  owner_id: string | null;
  channel: FeedbackChannel;
  title: string;
  status: FeedbackStatus;
  version: number;
  updated_at: Date;
  [key: string]: unknown;
};
type Attachment = {
  id: string;
  request_id: string;
  message_id: string | null;
  uploaded_by: string | null;
  filename: string;
  mime_type: string;
  size: number;
  created_at: Date;
};
type Message = {
  id: string;
  author_id: string | null;
  kind: string;
  body: string;
  version: number;
  deleted_at: Date | null;
  [key: string]: unknown;
};
const MAX_SIZE = 10 * 1024 * 1024;
const TERMINAL = new Set([FeedbackStatus.CLOSED, FeedbackStatus.RESOLVED]);

@Injectable()
export class FeedbackService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(FeedbackService.name);
  private cleanupTimer?: ReturnType<typeof setInterval>;
  constructor(
    private readonly db: DataSource,
    private readonly attachmentVault: FeedbackAttachmentStorageService,
  ) {}

  async onModuleInit() {
    await this.cleanupFiles().catch(() =>
      this.logger.warn('Feedback file cleanup will be retried'),
    );
    this.cleanupTimer = setInterval(() => {
      void this.cleanupFiles().catch(() =>
        this.logger.warn('Feedback file cleanup will be retried'),
      );
    }, 300_000);
    this.cleanupTimer.unref();
  }
  onModuleDestroy() {
    if (this.cleanupTimer) clearInterval(this.cleanupTimer);
  }

  private audience(actor: FeedbackActor) {
    if (actor.role === 'GUEST') return false;
    if (![UserRole.STUDENT, UserRole.SYSTEM_ADMIN].includes(actor.role))
      throw new ForbiddenException(
        'Feedback is available to students and system administrators',
      );
    return actor.role === UserRole.SYSTEM_ADMIN;
  }
  private async access(
    actor: FeedbackActor,
    id: string,
    manager = this.db.manager,
    lock = false,
  ): Promise<Ticket> {
    const rows = await manager.query<Ticket[]>(
      `
      SELECT r.*, COALESCE(u.full_name,r.contact_name) AS owner_name, COALESCE(u.email,r.contact_email) AS owner_email
      FROM feedback_requests r LEFT JOIN users u ON u.id=r.owner_id
      WHERE r.id=$1 AND ($2::boolean OR r.owner_id=$3 OR (r.owner_id IS NULL AND r.id=$4))
      ${lock ? 'FOR UPDATE OF r' : ''}
    `,
      [
        id,
        this.audience(actor),
        actor.userId,
        actor.role === 'GUEST' ? actor.requestId : null,
      ],
    );
    if (!rows[0]) throw new NotFoundException('Feedback request not found');
    return rows[0];
  }

  async list(actor: FeedbackActor, query: FeedbackQueryDto) {
    const admin = this.audience(actor);
    const params: unknown[] = [admin, actor.userId];
    const where = ['($1::boolean OR r.owner_id=$2)'];
    if (query.channel) {
      params.push(query.channel);
      where.push(`r.channel=$${params.length}`);
    }
    if (query.status) {
      params.push(query.status);
      where.push(`r.status=$${params.length}`);
    }
    if (query.kind) {
      params.push(query.kind);
      where.push(`r.kind=$${params.length}`);
    }
    if (query.waiting) where.push(AWAITING_ADMIN_SQL);
    if (query.search?.trim()) {
      params.push(`%${query.search.trim().replace(/[\\%_]/g, '\\$&')}%`);
      where.push(
        `(r.title ILIKE $${params.length} OR r.description ILIKE $${params.length})`,
      );
    }
    const filter = where.join(' AND ');
    const totals = await this.db.query<Array<{ total: string }>>(
      `SELECT count(*) AS total FROM feedback_requests r WHERE ${filter}`,
      params,
    );
    const limit = query.limit || 20,
      page = query.page || 1;
    const rows = await this.db.query<Array<Record<string, unknown>>>(
      `
      SELECT r.id,r.title,r.kind,r.area,r.channel,r.category,r.impact,r.assigned_to,r.status,r.version,r.created_at,r.updated_at,
        left(r.description,160) AS preview,COALESCE(u.full_name,r.contact_name) AS owner_name,
        (v.read_at IS NULL OR v.read_at<r.updated_at) AS unread,
        (SELECT count(*)::int FROM feedback_messages m WHERE m.request_id=r.id AND m.kind='COMMENT' AND m.deleted_at IS NULL) AS reply_count,
        (SELECT count(*)::int FROM feedback_attachments a WHERE a.request_id=r.id) AS attachment_count
      FROM feedback_requests r LEFT JOIN users u ON u.id=r.owner_id
      LEFT JOIN feedback_reads v ON v.request_id=r.id AND v.user_id=$2
      WHERE ${filter} ORDER BY CASE WHEN r.channel='SUPPORT' AND r.impact='BLOCKED' AND r.status NOT IN ('RESOLVED','CLOSED') THEN 0 ELSE 1 END,r.updated_at DESC,r.id DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}
    `,
      [...params, limit, (page - 1) * limit],
    );
    const summaries = await this.db.query<Array<Record<string, string>>>(
      `
      SELECT count(*) AS total,
        count(*) FILTER(WHERE status NOT IN ('RESOLVED','CLOSED')) AS open,
        count(*) FILTER(WHERE status='NEEDS_INFO') AS needs_info,
        count(*) FILTER(WHERE status IN ('RESOLVED','CLOSED')) AS resolved
      FROM feedback_requests WHERE ($1::boolean OR owner_id=$2)
    `,
      [admin, actor.userId],
    );
    return {
      data: rows,
      total: Number(totals[0].total),
      page,
      limit,
      total_pages: Math.ceil(Number(totals[0].total) / limit),
      summary: Object.fromEntries(
        Object.entries(summaries[0]).map(([key, value]) => [
          key,
          Number(value),
        ]),
      ),
    };
  }

  async get(actor: FeedbackActor, id: string) {
    const ticket = await this.access(actor, id);
    const conversation = await this.loadMessages(id);
    const attachments = await this.db.query<Attachment[]>(
      `SELECT id,request_id,message_id,uploaded_by,filename,mime_type,size,created_at FROM feedback_attachments WHERE request_id=$1 AND message_id IS NULL ORDER BY created_at,id`,
      [id],
    );
    // Mark exactly the snapshot read, so a concurrent reply is not accidentally acknowledged.
    if (actor.userId)
      await this.db.query(
        `INSERT INTO feedback_reads(request_id,user_id,read_at) VALUES($1,$2,$3)
      ON CONFLICT(request_id,user_id) DO UPDATE SET read_at=GREATEST(feedback_reads.read_at,EXCLUDED.read_at)`,
        [id, actor.userId, ticket.updated_at],
      );
    const {
      guest_key_hash: _key,
      guest_expires_at: _expiry,
      client_id: _client,
      ...safe
    } = ticket;
    void _key;
    void _expiry;
    void _client;
    return { ...safe, attachments, ...conversation };
  }

  async messages(actor: FeedbackActor, id: string, before?: string) {
    await this.access(actor, id);
    return this.loadMessages(id, before);
  }
  private async loadMessages(id: string, before?: string) {
    const rows = await this.db.query<Message[]>(
      `
      SELECT m.id,m.request_id,m.author_id,m.author_role,m.kind,m.body,m.previous_status,m.new_status,m.version,m.created_at,m.edited_at,m.deleted_at,u.full_name AS author_name
      FROM feedback_messages m LEFT JOIN users u ON u.id=m.author_id
      WHERE m.request_id=$1 AND ($2::uuid IS NULL OR m.position<(SELECT position FROM feedback_messages WHERE id=$2 AND request_id=$1))
      ORDER BY m.position DESC LIMIT 51`,
      [id, before || null],
    );
    const has_more = rows.length > 50;
    const messages = rows.slice(0, 50).reverse();
    const attachments = messages.length
      ? await this.db.query<Attachment[]>(
          `
      SELECT id,request_id,message_id,uploaded_by,filename,mime_type,size,created_at
      FROM feedback_attachments WHERE request_id=$1 AND message_id=ANY($2::uuid[]) ORDER BY created_at,id`,
          [id, messages.map((row) => row.id)],
        )
      : [];
    return {
      messages: messages.map((message) => ({
        ...message,
        attachments: attachments.filter(
          (file) => file.message_id === message.id,
        ),
      })),
      has_more,
    };
  }

  async create(
    actor: FeedbackActor,
    dto: CreateFeedbackDto,
    files: UploadedResourceFile[],
  ) {
    if (actor.role !== UserRole.STUDENT)
      throw new ForbiddenException('Only students can submit feedback');
    this.validateFiles(files);
    this.validateSupport(dto);
    const stored: string[] = [];
    let id: string;
    try {
      id = await this.db.transaction(async (manager) => {
        const rows = await manager.query<Array<{ id: string }>>(
          `
          INSERT INTO feedback_requests(owner_id,client_id,kind,area,title,description,steps,expected,source_path,context,channel,category,impact,reference)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb,$11,$12,$13,$14)
          ON CONFLICT(owner_id,client_id) DO NOTHING RETURNING id`,
          [
            actor.userId,
            dto.client_id,
            dto.kind,
            dto.area,
            dto.title,
            dto.description,
            dto.steps || null,
            dto.expected || null,
            dto.source_path || null,
            JSON.stringify({
              user_agent: dto.user_agent,
              viewport_width: dto.viewport_width,
              viewport_height: dto.viewport_height,
              locale: dto.locale,
            }),
            dto.channel,
            dto.category || null,
            dto.impact || null,
            dto.reference || null,
          ],
        );
        if (!rows[0]) {
          const [existing] = await manager.query<Array<{ id: string }>>(
            'SELECT id FROM feedback_requests WHERE owner_id=$1 AND client_id=$2',
            [actor.userId, dto.client_id],
          );
          return existing.id;
        }
        await this.storeFiles(manager, actor, rows[0].id, null, files, stored);
        await this.notify(
          manager,
          actor,
          rows[0].id,
          actor.userId,
          dto.channel === FeedbackChannel.SUPPORT
            ? 'New support request'
            : 'New private feedback',
          `A student submitted “${dto.title}”. Open it to review and reply.`,
          true,
        );
        return rows[0].id;
      });
    } catch (error) {
      await this.discard(stored);
      throw error;
    }
    return this.get(actor, id);
  }

  async edit(actor: FeedbackActor, id: string, dto: EditFeedbackDto) {
    await this.db.transaction(async (manager) => {
      const ticket = await this.access(actor, id, manager, true);
      if (ticket.owner_id !== actor.userId)
        throw new ForbiddenException('Only the student can edit their request');
      this.version(ticket, dto.version);
      this.validateSupport({ ...dto, channel: ticket.channel });
      await manager.query(
        `UPDATE feedback_requests SET kind=$2,area=$3,title=$4,description=$5,steps=$6,expected=$7,category=$8,impact=$9,reference=$10,version=version+1,updated_at=clock_timestamp() WHERE id=$1`,
        [
          id,
          dto.kind,
          dto.area,
          dto.title,
          dto.description,
          dto.steps || null,
          dto.expected || null,
          dto.category || null,
          dto.impact || null,
          dto.reference || null,
        ],
      );
      await this.event(manager, actor, id, 'EDIT', 'Request details updated');
    });
    return this.get(actor, id);
  }

  async status(actor: FeedbackActor, id: string, dto: FeedbackStatusDto) {
    await this.db.transaction(async (manager) => {
      const ticket = await this.access(actor, id, manager, true);
      if (
        actor.role !== UserRole.SYSTEM_ADMIN &&
        !(
          dto.status === FeedbackStatus.CLOSED ||
          (dto.status === FeedbackStatus.OPEN && TERMINAL.has(ticket.status))
        )
      )
        throw new ForbiddenException(
          'Students can close or reopen their own requests',
        );
      if (
        ticket.channel === FeedbackChannel.SUPPORT &&
        dto.status === FeedbackStatus.PLANNED
      )
        throw new BadRequestException(
          'Support cases cannot be placed on the product roadmap',
        );
      if (ticket.status === dto.status) return;
      this.version(ticket, dto.version);
      await this.changeStatus(manager, actor, ticket, dto.status);
      if (
        actor.role !== UserRole.SYSTEM_ADMIN &&
        dto.status === FeedbackStatus.CLOSED &&
        ticket.status === FeedbackStatus.RESOLVED
      )
        await manager.query(
          'UPDATE feedback_requests SET resolution_confirmed_at=clock_timestamp() WHERE id=$1',
          [id],
        );
      await this.notify(
        manager,
        actor,
        id,
        ticket.owner_id,
        'Feedback status updated',
        `“${ticket.title}” has a new status. Open your request for the update.`,
        actor.role !== UserRole.SYSTEM_ADMIN,
      );
    });
    return this.get(actor, id);
  }

  async reply(
    actor: FeedbackActor,
    id: string,
    dto: FeedbackReplyDto,
    files: UploadedResourceFile[],
  ) {
    this.validateFiles(files, actor.role === 'GUEST');
    if (!dto.body?.trim() && !files.length)
      throw new BadRequestException('Write a reply or attach a file');
    if (dto.status && actor.role !== UserRole.SYSTEM_ADMIN)
      throw new ForbiddenException(
        'Only administrators can set a status with a reply',
      );
    const stored: string[] = [];
    try {
      await this.db.transaction(async (manager) => {
        const ticket = await this.access(actor, id, manager, true);
        const rows = await manager.query<Array<{ id: string }>>(
          `
          INSERT INTO feedback_messages(request_id,client_id,author_id,author_role,body) VALUES($1,$2,$3,$4,$5)
          ON CONFLICT(request_id,client_id) DO NOTHING RETURNING id`,
          [id, dto.client_id, actor.userId, actor.role, dto.body?.trim() || ''],
        );
        if (!rows[0]) return;
        await this.storeFiles(manager, actor, id, rows[0].id, files, stored);
        const status =
          actor.role === UserRole.SYSTEM_ADMIN
            ? dto.status || ticket.status
            : TERMINAL.has(ticket.status)
              ? FeedbackStatus.OPEN
              : ticket.status === FeedbackStatus.NEEDS_INFO
                ? FeedbackStatus.IN_REVIEW
                : ticket.status;
        if (
          ticket.channel === FeedbackChannel.SUPPORT &&
          status === FeedbackStatus.PLANNED
        )
          throw new BadRequestException('Choose a support status');
        if (status !== ticket.status)
          await this.changeStatus(manager, actor, ticket, status);
        else
          await manager.query(
            'UPDATE feedback_requests SET version=version+1,updated_at=clock_timestamp() WHERE id=$1',
            [id],
          );
        await this.notify(
          manager,
          actor,
          id,
          ticket.owner_id,
          actor.role === UserRole.SYSTEM_ADMIN
            ? 'Reply to your feedback'
            : 'Student replied to feedback',
          `There is a new reply to “${ticket.title}”.`,
          actor.role !== UserRole.SYSTEM_ADMIN,
        );
      });
    } catch (error) {
      await this.discard(stored);
      throw error;
    }
    return this.get(actor, id);
  }

  async editMessage(
    actor: FeedbackActor,
    id: string,
    messageId: string,
    dto: EditFeedbackMessageDto,
  ) {
    await this.db.transaction(async (manager) => {
      await this.access(actor, id, manager, true);
      const message = await this.message(manager, id, messageId);
      if (
        message.author_id !== actor.userId ||
        message.kind !== 'COMMENT' ||
        message.deleted_at
      )
        throw new ForbiddenException('Only the author can edit a reply');
      this.version(message, dto.version);
      await manager.query(
        'UPDATE feedback_messages SET body=$3,version=version+1,edited_at=clock_timestamp() WHERE id=$1 AND request_id=$2',
        [messageId, id, dto.body],
      );
      await manager.query(
        'UPDATE feedback_requests SET version=version+1,updated_at=clock_timestamp() WHERE id=$1',
        [id],
      );
    });
    return this.get(actor, id);
  }
  async removeMessage(actor: FeedbackActor, id: string, messageId: string) {
    await this.db.transaction(async (manager) => {
      await this.access(actor, id, manager, true);
      const message = await this.message(manager, id, messageId);
      if (
        (message.author_id !== actor.userId &&
          actor.role !== UserRole.SYSTEM_ADMIN) ||
        message.kind !== 'COMMENT'
      )
        throw new ForbiddenException('This reply cannot be removed');
      await manager.query(
        'DELETE FROM feedback_attachments WHERE request_id=$1 AND message_id=$2',
        [id, messageId],
      );
      await manager.query(
        "UPDATE feedback_messages SET body='',deleted_at=clock_timestamp(),version=version+1 WHERE id=$1 AND request_id=$2",
        [messageId, id],
      );
      await manager.query(
        'UPDATE feedback_requests SET version=version+1,updated_at=clock_timestamp() WHERE id=$1',
        [id],
      );
    });
    await this.cleanupFiles().catch(() =>
      this.logger.warn('Feedback file cleanup will be retried'),
    );
  }

  async remove(actor: FeedbackActor, id: string) {
    await this.db.transaction(async (manager) => {
      await this.access(actor, id, manager, true);
      await manager.query(
        "DELETE FROM notifications WHERE notification_type='SYSTEM' AND target_url=ANY($1::text[])",
        [[`/feedback?request=${id}`, `/admin/feedback?request=${id}`]],
      );
      await manager.query('DELETE FROM feedback_requests WHERE id=$1', [id]);
    });
    await this.cleanupFiles().catch(() =>
      this.logger.warn('Feedback file cleanup will be retried'),
    );
  }
  async openAttachment(actor: FeedbackActor, id: string, attachmentId: string) {
    await this.access(actor, id);
    const [file] = await this.db.query<
      Array<Attachment & { storage_key: string }>
    >('SELECT * FROM feedback_attachments WHERE request_id=$1 AND id=$2', [
      id,
      attachmentId,
    ]);
    if (!file) throw new NotFoundException('Attachment not found');
    return {
      ...file,
      stream: await this.attachmentVault.open(file.storage_key),
    };
  }
  async removeAttachment(
    actor: FeedbackActor,
    id: string,
    attachmentId: string,
  ) {
    await this.db.transaction(async (manager) => {
      await this.access(actor, id, manager, true);
      const [file] = await manager.query<Attachment[]>(
        'SELECT uploaded_by FROM feedback_attachments WHERE request_id=$1 AND id=$2',
        [id, attachmentId],
      );
      if (!file) throw new NotFoundException('Attachment not found');
      if (
        file.uploaded_by !== actor.userId &&
        actor.role !== UserRole.SYSTEM_ADMIN
      )
        throw new ForbiddenException(
          'Only the uploader or an administrator can remove this file',
        );
      await manager.query(
        'DELETE FROM feedback_attachments WHERE request_id=$1 AND id=$2',
        [id, attachmentId],
      );
      await manager.query(
        'UPDATE feedback_requests SET version=version+1,updated_at=clock_timestamp() WHERE id=$1',
        [id],
      );
    });
    await this.cleanupFiles().catch(() =>
      this.logger.warn('Feedback file cleanup will be retried'),
    );
  }

  private validateSupport(dto: {
    channel?: FeedbackChannel;
    category?: unknown;
    impact?: unknown;
  }) {
    if (
      dto.channel === FeedbackChannel.SUPPORT &&
      (!dto.category || !dto.impact)
    )
      throw new BadRequestException(
        'Choose the support topic and how it affects you',
      );
  }
  async guestActor(
    id: string,
    key: string | undefined,
  ): Promise<FeedbackActor> {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key))
      throw new NotFoundException(
        'Support case not found or tracking code expired',
      );
    const [row] = await this.db.query<Array<{ id: string }>>(
      "SELECT id FROM feedback_requests WHERE id=$1 AND owner_id IS NULL AND channel='SUPPORT' AND guest_key_hash=$2 AND guest_expires_at>clock_timestamp()",
      [id, createHash('sha256').update(key).digest('hex')],
    );
    if (!row)
      throw new NotFoundException(
        'Support case not found or tracking code expired',
      );
    return { userId: null, role: 'GUEST', requestId: id };
  }
  async createGuest(
    dto: GuestSupportDto,
    key: string | undefined,
    files: UploadedResourceFile[],
  ) {
    if (typeof key !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(key))
      throw new BadRequestException('A secure tracking key is required');
    dto.channel = FeedbackChannel.SUPPORT;
    this.validateSupport(dto);
    this.validateFiles(files, true);
    const hash = createHash('sha256').update(key).digest('hex'),
      stored: string[] = [];
    let id: string;
    try {
      id = await this.db.transaction(async (manager) => {
        const [row] = await manager.query<Array<{ id: string }>>(
          `INSERT INTO feedback_requests(owner_id,client_id,channel,kind,area,title,description,steps,expected,source_path,category,impact,reference,contact_name,contact_email,guest_key_hash,guest_expires_at,context)
          VALUES(NULL,$1,'SUPPORT',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,clock_timestamp()+interval '90 days',$15::jsonb)
          ON CONFLICT(client_id) WHERE owner_id IS NULL DO NOTHING RETURNING id`,
          [
            dto.client_id,
            dto.kind,
            dto.area,
            dto.title,
            dto.description,
            dto.steps || null,
            dto.expected || null,
            dto.source_path || null,
            dto.category,
            dto.impact,
            dto.reference || null,
            dto.contact_name,
            dto.contact_email,
            hash,
            JSON.stringify({
              user_agent: dto.user_agent,
              viewport_width: dto.viewport_width,
              viewport_height: dto.viewport_height,
              locale: dto.locale,
            }),
          ],
        );
        if (!row) {
          const [existing] = await manager.query<Array<{ id: string }>>(
            'SELECT id FROM feedback_requests WHERE client_id=$1 AND owner_id IS NULL AND guest_key_hash=$2 AND guest_expires_at>clock_timestamp()',
            [dto.client_id, hash],
          );
          if (!existing)
            throw new ConflictException('Please start a new support request');
          return existing.id;
        }
        const actor: FeedbackActor = {
          userId: null,
          role: 'GUEST',
          requestId: row.id,
        };
        await this.storeFiles(manager, actor, row.id, null, files, stored);
        await this.notify(
          manager,
          actor,
          row.id,
          null,
          'New support request',
          'A signed-out visitor needs help. Contact details are unverified.',
          true,
        );
        return row.id;
      });
    } catch (error) {
      await this.discard(stored);
      throw error;
    }
    return this.get({ userId: null, role: 'GUEST', requestId: id }, id);
  }
  async team(actor: FeedbackActor) {
    if (actor.role !== UserRole.SYSTEM_ADMIN) throw new ForbiddenException();
    return this.db.query<Array<{ id: string; full_name: string }>>(
      "SELECT id,full_name FROM users WHERE role='SYSTEM_ADMIN' AND status='ACTIVE' ORDER BY full_name,id",
    );
  }
  async assign(actor: FeedbackActor, id: string, dto: FeedbackAssignmentDto) {
    if (actor.role !== UserRole.SYSTEM_ADMIN) throw new ForbiddenException();
    await this.db.transaction(async (manager) => {
      const ticket = await this.access(actor, id, manager, true);
      this.version(ticket, dto.version);
      if (dto.assigned_to) {
        const [user] = await manager.query<Array<{ id: string }>>(
          "SELECT id FROM users WHERE id=$1 AND role='SYSTEM_ADMIN' AND status='ACTIVE'",
          [dto.assigned_to],
        );
        if (!user)
          throw new BadRequestException('Choose an active administrator');
      }
      await manager.query(
        'UPDATE feedback_requests SET assigned_to=$2,version=version+1,updated_at=clock_timestamp() WHERE id=$1',
        [id, dto.assigned_to || null],
      );
      await this.event(
        manager,
        actor,
        id,
        'EDIT',
        dto.assigned_to
          ? 'A team member took ownership'
          : 'Request returned to the team queue',
      );
    });
    return this.get(actor, id);
  }

  private version(row: { version: number }, expected: number) {
    if (row.version !== expected)
      throw new ConflictException(
        'This request changed. Refresh it before saving your edits.',
      );
  }
  private async message(manager: EntityManager, id: string, messageId: string) {
    const [message] = await manager.query<Message[]>(
      'SELECT * FROM feedback_messages WHERE request_id=$1 AND id=$2',
      [id, messageId],
    );
    if (!message) throw new NotFoundException('Reply not found');
    return message;
  }
  private async event(
    manager: EntityManager,
    actor: FeedbackActor,
    id: string,
    kind: string,
    body: string,
    before?: string,
    after?: string,
  ) {
    await manager.query(
      'INSERT INTO feedback_messages(request_id,author_id,author_role,kind,body,previous_status,new_status) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [id, actor.userId, actor.role, kind, body, before || null, after || null],
    );
  }
  private async changeStatus(
    manager: EntityManager,
    actor: FeedbackActor,
    ticket: Ticket,
    status: FeedbackStatus,
  ) {
    await manager.query(
      'UPDATE feedback_requests SET status=$2,resolution_confirmed_at=NULL,version=version+1,updated_at=clock_timestamp() WHERE id=$1',
      [ticket.id, status],
    );
    await this.event(
      manager,
      actor,
      ticket.id,
      'STATUS',
      '',
      ticket.status,
      status,
    );
  }
  private async notify(
    manager: EntityManager,
    actor: FeedbackActor,
    id: string,
    owner: string | null,
    title: string,
    body: string,
    admins: boolean,
  ) {
    const recipients = await manager.query<Array<{ id: string }>>(
      admins
        ? "SELECT id FROM users WHERE role='SYSTEM_ADMIN' AND status='ACTIVE' AND ($1::uuid IS NULL OR id<>$1)"
        : "SELECT id FROM users WHERE id=$1 AND status='ACTIVE'",
      [admins ? actor.userId : owner],
    );
    if (!recipients.length) return;
    const [notification] = await manager.query<Array<{ id: string }>>(
      `INSERT INTO notifications(title,message,target_url,notification_type,created_by) VALUES($1,$2,$3,'SYSTEM',$4) RETURNING id`,
      [
        title,
        body,
        `${admins ? '/admin/feedback' : '/feedback'}?request=${id}`,
        actor.userId,
      ],
    );
    await manager.query(
      "INSERT INTO user_notifications(notification_id,user_id,notification_status) SELECT $1,unnest($2::uuid[]),'UNREAD'",
      [notification.id, recipients.map((row) => row.id)],
    );
  }
  private validateFiles(files: UploadedResourceFile[], guest = false) {
    // TypeScript types and multipart decorators are not runtime validation.
    if (!Array.isArray(files))
      throw new BadRequestException('Attachments must be a file array');
    for (const file of files) {
      if (
        !file ||
        typeof file !== 'object' ||
        !Buffer.isBuffer(file.buffer) ||
        typeof file.originalname !== 'string' ||
        typeof file.mimetype !== 'string' ||
        !Number.isSafeInteger(file.size) ||
        file.size < 1 ||
        file.size !== file.buffer.length
      ) {
        throw new BadRequestException('Invalid attachment data');
      }
    }
    if (
      guest &&
      (files.length > 2 || files.some((file) => file.size > 3 * 1024 * 1024))
    )
      throw new BadRequestException(
        'Signed-out support accepts two files, up to 3 MB each',
      );
    if (files.length > 5)
      throw new BadRequestException('Attach up to five files');
    for (const file of files) {
      if (
        !file.buffer?.length ||
        file.buffer.length > MAX_SIZE ||
        file.size !== file.buffer.length
      )
        throw new BadRequestException(
          'Each attachment must be non-empty and at most 10 MB',
        );
      this.resourceType(file.mimetype);
    }
  }
  private resourceType(mime: string) {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(mime))
      return ResourceType.IMAGE;
    if (mime === 'application/pdf') return ResourceType.PDF;
    if (['video/mp4', 'video/webm'].includes(mime)) return ResourceType.VIDEO;
    throw new BadRequestException(
      'Attach PNG, JPEG, WebP, PDF, MP4 or WebM files',
    );
  }
  private async storeFiles(
    manager: EntityManager,
    actor: FeedbackActor,
    id: string,
    messageId: string | null,
    files: UploadedResourceFile[],
    stored: string[],
  ) {
    for (const file of files) {
      const fileId = randomUUID();
      const saved = await this.attachmentVault.storeEncryptedAttachment(
        fileId,
        this.resourceType(file.mimetype),
        file,
      );
      stored.push(saved.storageKey);
      await manager.query(
        'INSERT INTO feedback_attachments(id,request_id,message_id,uploaded_by,filename,mime_type,storage_key,size) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',
        [
          fileId,
          id,
          messageId,
          actor.userId,
          saved.originalFilename,
          saved.mimeType,
          saved.storageKey,
          saved.size,
        ],
      );
    }
  }
  private async discard(keys: string[]) {
    for (const key of keys) {
      try {
        await this.attachmentVault.remove(key);
      } catch {
        await this.db
          .query(
            'INSERT INTO feedback_file_cleanup(storage_key) VALUES($1) ON CONFLICT DO NOTHING',
            [key],
          )
          .catch(() =>
            this.logger.warn('A rolled-back feedback upload needs cleanup'),
          );
      }
    }
  }
  async cleanupFiles() {
    await this.db.transaction(async (manager) => {
      const files = await manager.query<Array<{ storage_key: string }>>(
        'SELECT storage_key FROM feedback_file_cleanup ORDER BY created_at LIMIT 20 FOR UPDATE SKIP LOCKED',
      );
      for (const file of files) {
        try {
          await this.attachmentVault.remove(file.storage_key);
          await manager.query(
            'DELETE FROM feedback_file_cleanup WHERE storage_key=$1',
            [file.storage_key],
          );
        } catch {
          this.logger.warn('Feedback attachment removal will be retried');
        }
      }
    });
  }
}
