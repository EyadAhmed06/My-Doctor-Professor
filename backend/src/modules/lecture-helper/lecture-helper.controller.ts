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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { UploadedResourceFile } from '../academic/resource-storage.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import {
  AskLectureDto,
  CreateLectureDto,
  LectureHelperSettingsDto,
} from './lecture-helper.dto';
import {
  LectureHelperService,
  MAX_LECTURE_FILE,
} from './lecture-helper.service';

const uuid = new ParseUUIDPipe({ version: '4' });

/** Lectures are private: even an administrator only reaches their own. */
@Controller('lecture-helper')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.STUDENT, UserRole.INSTRUCTOR, UserRole.SYSTEM_ADMIN)
export class LectureHelperController {
  constructor(private readonly helper: LectureHelperService) {}

  @Get('access')
  @Header('Cache-Control', 'private, no-store')
  access(@CurrentUser() actor: AuthenticatedUser) {
    return this.helper.access(actor);
  }

  @Get('settings')
  @Roles(UserRole.SYSTEM_ADMIN)
  @Header('Cache-Control', 'private, no-store')
  settings() {
    return this.helper.adminSettings();
  }

  @Put('settings')
  @Roles(UserRole.SYSTEM_ADMIN)
  saveSettings(@Body() dto: LectureHelperSettingsDto) {
    return this.helper.saveSettings(dto);
  }

  @Get('lectures')
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.helper.list(actor);
  }

  @Post('lectures')
  @RateLimit({
    key: 'lecture-helper-create',
    maximum: 12,
    windowSeconds: 3600,
    scope: 'user',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_LECTURE_FILE,
        files: 1,
        fields: 4,
        fieldSize: 512 * 1024,
      },
    }),
  )
  create(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateLectureDto,
    @UploadedFile() file?: UploadedResourceFile,
  ) {
    return this.helper.create(actor, dto, file);
  }

  @Get('lectures/:id')
  @Header('Cache-Control', 'private, no-store')
  get(@CurrentUser() actor: AuthenticatedUser, @Param('id', uuid) id: string) {
    return this.helper.get(actor, id);
  }

  @Post('lectures/:id/retry')
  @RateLimit({
    key: 'lecture-helper-retry',
    maximum: 12,
    windowSeconds: 3600,
    scope: 'user',
  })
  retry(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
  ) {
    return this.helper.retry(actor, id);
  }

  @Delete('lectures/:id')
  @HttpCode(204)
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
  ) {
    await this.helper.remove(actor, id);
  }

  @Post('lectures/:id/questions')
  @RateLimit({
    key: 'lecture-helper-ask',
    maximum: 10,
    windowSeconds: 60,
    scope: 'user',
  })
  ask(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', uuid) id: string,
    @Body() dto: AskLectureDto,
  ) {
    return this.helper.ask(actor, id, dto.question);
  }
}
