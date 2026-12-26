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
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import { AddVideoDto } from './library.dto';
import { LibraryService } from './library.service';

const uuid = new ParseUUIDPipe({ version: '4' });

@Controller('library')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.STUDENT, UserRole.INSTRUCTOR, UserRole.SYSTEM_ADMIN)
export class LibraryController {
  constructor(private readonly library: LibraryService) {}

  @Get('access')
  @Header('Cache-Control', 'private, no-store')
  access(@CurrentUser() actor: AuthenticatedUser) {
    return this.library.access(actor);
  }

  @Get()
  @Header('Cache-Control', 'private, no-store')
  list(@CurrentUser() actor: AuthenticatedUser) {
    return this.library.list(actor);
  }

  @Get('lectures/:id')
  @Header('Cache-Control', 'private, no-store')
  lecture(
    @Param('id', uuid) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.library.lecture(actor, id);
  }

  @Post('lectures/:id/videos')
  @Roles(UserRole.INSTRUCTOR, UserRole.SYSTEM_ADMIN)
  @RateLimit({ key: 'library-add', maximum: 300, windowSeconds: 3600 })
  add(
    @Param('id', uuid) id: string,
    @Body() dto: AddVideoDto,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.library.add(actor, id, dto);
  }

  @Delete('videos/:id')
  @Roles(UserRole.INSTRUCTOR, UserRole.SYSTEM_ADMIN)
  @HttpCode(204)
  remove(
    @Param('id', uuid) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ) {
    return this.library.remove(actor, id);
  }
}
