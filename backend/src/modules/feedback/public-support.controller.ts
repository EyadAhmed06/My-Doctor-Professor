import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { Public } from '../auth/decorators/public.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import type { UploadedResourceFile } from '../academic/resource-storage.service';
import {
  FeedbackMessagesDto,
  FeedbackReplyDto,
  FeedbackStatusDto,
  GuestSupportDto,
} from './feedback.dto';
import { FeedbackService } from './feedback.service';
const uuid = new ParseUUIDPipe({ version: '4' });
const files = () =>
  FilesInterceptor('attachments', 2, {
    limits: {
      fileSize: 3 * 1024 * 1024,
      files: 2,
      fields: 20,
      fieldSize: 32 * 1024,
    },
  });
// Public intake remains available when sign-in is broken. Existing cases require a private capability.
@Public()
@Controller('support/public')
@RateLimit({
  key: 'public-support-read',
  maximum: 60,
  windowSeconds: 300,
  scope: 'ip',
})
export class PublicSupportController {
  constructor(private readonly feedback: FeedbackService) {}
  @Post()
  @RateLimit({
    key: 'public-support-create',
    maximum: 3,
    windowSeconds: 3600,
    scope: 'ip',
  })
  @UseInterceptors(files())
  create(
    @Body() dto: GuestSupportDto,
    @Headers('x-support-key') key: string | undefined,
    @UploadedFiles() attachments?: UploadedResourceFile[],
  ) {
    return this.feedback.createGuest(dto, key, attachments || []);
  }
  @Get(':id')
  @Header('Cache-Control', 'private, no-store')
  async get(
    @Param('id', uuid) id: string,
    @Headers('x-support-key') key: string | undefined,
  ) {
    return this.feedback.get(await this.feedback.guestActor(id, key), id);
  }
  @Get(':id/messages')
  @Header('Cache-Control', 'private, no-store')
  async messages(
    @Param('id', uuid) id: string,
    @Headers('x-support-key') key: string | undefined,
    @Query() query: FeedbackMessagesDto,
  ) {
    return this.feedback.messages(
      await this.feedback.guestActor(id, key),
      id,
      query.before,
    );
  }
  @Post(':id/messages')
  @RateLimit({
    key: 'public-support-reply',
    maximum: 10,
    windowSeconds: 3600,
    scope: 'ip',
  })
  @UseInterceptors(files())
  async reply(
    @Param('id', uuid) id: string,
    @Headers('x-support-key') key: string | undefined,
    @Body() dto: FeedbackReplyDto,
    @UploadedFiles() attachments?: UploadedResourceFile[],
  ) {
    return this.feedback.reply(
      await this.feedback.guestActor(id, key),
      id,
      dto,
      attachments || [],
    );
  }
  @Put(':id/status')
  async status(
    @Param('id', uuid) id: string,
    @Headers('x-support-key') key: string | undefined,
    @Body() dto: FeedbackStatusDto,
  ) {
    return this.feedback.status(
      await this.feedback.guestActor(id, key),
      id,
      dto,
    );
  }
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @Param('id', uuid) id: string,
    @Headers('x-support-key') key: string | undefined,
  ) {
    await this.feedback.remove(await this.feedback.guestActor(id, key), id);
  }
  @Get(':id/attachments/:fileId')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  async attachment(
    @Param('id', uuid) id: string,
    @Param('fileId', uuid) fileId: string,
    @Headers('x-support-key') key: string | undefined,
  ) {
    const file = await this.feedback.openAttachment(
      await this.feedback.guestActor(id, key),
      id,
      fileId,
    );
    return new StreamableFile(file.stream, {
      type: file.mime_type,
      length: file.size,
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.filename)}`,
    });
  }
}
