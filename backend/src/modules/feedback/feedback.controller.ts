import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import type { UploadedResourceFile } from '../academic/resource-storage.service';
import {
  CreateFeedbackDto,
  EditFeedbackDto,
  EditFeedbackMessageDto,
  FeedbackMessagesDto,
  FeedbackQueryDto,
  FeedbackReplyDto,
  FeedbackStatusDto,
  FeedbackAssignmentDto,
} from './feedback.dto';
import { FeedbackService } from './feedback.service';

const uuid = new ParseUUIDPipe({ version: '4' });
const files = () =>
  FilesInterceptor('attachments', 5, {
    limits: {
      fileSize: 10 * 1024 * 1024,
      files: 5,
      fields: 20,
      fieldSize: 32 * 1024,
    },
  });

@Controller('feedback')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.STUDENT, UserRole.SYSTEM_ADMIN)
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  @Get() @Header('Cache-Control', 'private, no-store') list(
    @CurrentUser() actor: AuthenticatedUser,
    @Query() query: FeedbackQueryDto,
  ) {
    return this.feedback.list(actor, query);
  }

  @Post()
  @Roles(UserRole.STUDENT)
  @RateLimit({
    key: 'feedback-create',
    maximum: 12,
    windowSeconds: 3600,
    scope: 'user',
  })
  @UseInterceptors(files())
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateFeedbackDto,
    @UploadedFiles() attachments?: UploadedResourceFile[],
  ) {
    return this.feedback.create(actor, dto, attachments || []);
  }

  @Get('team') team(@CurrentUser() actor: AuthenticatedUser) {
    return this.feedback.team(actor);
  }
  @Put(':id/assignment') assign(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Body() dto: FeedbackAssignmentDto,
  ) {
    return this.feedback.assign(actor, id, dto);
  }

  @Get(':id') @Header('Cache-Control', 'private, no-store') get(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
  ) {
    return this.feedback.get(actor, id);
  }
  @Put(':id')
  edit(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Body() dto: EditFeedbackDto,
  ) {
    return this.feedback.edit(actor, id, dto);
  }
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
  ) {
    await this.feedback.remove(actor, id);
  }

  @Put(':id/status')
  status(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Body() dto: FeedbackStatusDto,
  ) {
    return this.feedback.status(actor, id, dto);
  }

  @Get(':id/messages')
  @Header('Cache-Control', 'private, no-store')
  messages(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Query() query: FeedbackMessagesDto,
  ) {
    return this.feedback.messages(actor, id, query.before);
  }
  @Post(':id/messages')
  @RateLimit({
    key: 'feedback-reply',
    maximum: 60,
    windowSeconds: 3600,
    scope: 'user',
  })
  @UseInterceptors(files())
  reply(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Body() dto: FeedbackReplyDto,
    @UploadedFiles() attachments?: UploadedResourceFile[],
  ) {
    return this.feedback.reply(actor, id, dto, attachments || []);
  }

  @Put(':id/messages/:messageId')
  editMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Param('messageId', uuid) messageId: string,
    @Body() dto: EditFeedbackMessageDto,
  ) {
    return this.feedback.editMessage(actor, id, messageId, dto);
  }
  @Delete(':id/messages/:messageId')
  @HttpCode(204)
  async removeMessage(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Param('messageId', uuid) messageId: string,
  ) {
    await this.feedback.removeMessage(actor, id, messageId);
  }

  @Get(':id/attachments/:attachmentId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async attachment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Param('attachmentId', uuid) attachmentId: string,
  ) {
    const file = await this.feedback.openAttachment(actor, id, attachmentId);
    return new StreamableFile(file.stream, {
      type: file.mime_type,
      length: file.size,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
  @Delete(':id/attachments/:attachmentId')
  @HttpCode(204)
  async removeAttachment(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Param('attachmentId', uuid) attachmentId: string,
  ) {
    await this.feedback.removeAttachment(actor, id, attachmentId);
  }
}
