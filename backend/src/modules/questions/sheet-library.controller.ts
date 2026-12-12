import {
  BadRequestException,
  ConflictException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  IsIn,
  IsUUID,
  Equals,
  IsString,
  Length,
  Matches,
} from 'class-validator';
import { randomUUID, createHash } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  unlink,
  writeFile,
} from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { buffer } from 'node:stream/consumers';
import { ResourceType } from '../../common/entities/resource.entity';
import { AcademicAccessService } from '../academic/academic-access.service';
import {
  ResourceStorageService,
  type UploadedResourceFile,
} from '../academic/resource-storage.service';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RateLimit } from '../auth/decorators/rate-limit.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../auth/strategies/jwt.strategy';
import { UserRole } from '../users/entities/user.entity';
import { PdfTextExtractionService } from './pdf-text-extraction.service';

class SaveSheet {
  @IsUUID() courseId!: string;
  @IsIn(['MCQ', 'Essay', 'Notes', 'Other']) kind!: string;
  @Equals('yes') rights!: string;
}
class RenameSheet {
  @IsString() @Length(1, 150) @Matches(/\S/) name!: string;
}
type Sheet = {
  id: string;
  courseId: string;
  kind: string;
  name: string;
  size: number;
  created: string;
};
const limit = 50 * 1024 * 1024;

// Private catalog on the same persistent volume as the originals. Never creates
// a student-facing academic resource. No client filename is used as a path.
@Controller('sheet-library')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.INSTRUCTOR)
export class SheetLibraryController {
  constructor(
    private config: ConfigService,
    private files: ResourceStorageService,
    private access: AcademicAccessService,
    private pdf: PdfTextExtractionService,
  ) {}
  // One writer per instructor on the API instance, so simultaneous uploads
  // cannot both spend the same free space or race a rename against deletion.
  private readonly writing = new Set<string>();
  private async mutate<T>(actor: AuthenticatedUser, fn: () => Promise<T>) {
    if (this.writing.has(actor.userId))
      throw new ConflictException(
        'Another sheet is being saved. Please try again in a moment.',
      );
    this.writing.add(actor.userId);
    try {
      return await fn();
    } finally {
      this.writing.delete(actor.userId);
    }
  }
  private folder(actor: AuthenticatedUser) {
    return join(
      resolve(this.config.get<string>('FILE_UPLOAD_PATH', './uploads')),
      'sheet-library',
      createHash('sha256').update(actor.userId).digest('hex'),
    );
  }
  private async lookup(actor: AuthenticatedUser, id: string): Promise<Sheet> {
    try {
      return JSON.parse(
        await readFile(join(this.folder(actor), id + '.json'), 'utf8'),
      ) as Sheet;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT')
        throw new NotFoundException('Sheet not found');
      throw e;
    }
  }
  private async save(actor: AuthenticatedUser, sheet: Sheet) {
    const target = join(this.folder(actor), sheet.id + '.json');
    const temp = target + '.' + randomUUID();
    await writeFile(temp, JSON.stringify(sheet), { flag: 'wx', mode: 0o600 });
    await rename(temp, target);
  }
  @Get()
  @Header('Cache-Control', 'private, no-store')
  async list(@CurrentUser() actor: AuthenticatedUser) {
    const dir = this.folder(actor);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    const rows: Sheet[] = [];
    for (const name of await readdir(dir)) {
      if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
      try {
        rows.push(await this.lookup(actor, name.slice(0, -5)));
      } catch (e) {
        if (!(e instanceof NotFoundException)) throw e;
      }
    }
    return rows.sort((a, b) => b.created.localeCompare(a.created));
  }
  @Post()
  @RateLimit({ key: 'sheet-save', maximum: 60, windowSeconds: 3600 })
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: limit, files: 1 } }),
  )
  async upload(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: SaveSheet,
    @UploadedFile() file: UploadedResourceFile,
  ) {
    await this.access.assertCourseReadable(dto.courseId, actor);
    if (!file?.buffer.length || file.size > limit)
      throw new BadRequestException('Choose a PDF up to 50 MB.');
    return this.mutate(actor, async () => {
      const existing = await this.list(actor);
      if (existing.reduce((n, s) => n + s.size, file.size) > 5 * 1024 ** 3)
        throw new BadRequestException(
          'Your 5 GB library is full. Remove an unused sheet first.',
        );
      const id = randomUUID();
      const stored = await this.files.store(id, ResourceType.PDF, file);
      // Multer receives browser multipart filenames as Latin-1. Recover UTF-8
      // when possible to keep Arabic course sheets searchable.
      const decoded = Buffer.from(file.originalname, 'latin1').toString('utf8');
      const title = (decoded.includes('�') ? file.originalname : decoded)
        .replace(/[^\p{L}\p{N}\p{M} ._()-]/gu, '_')
        .replace(/\.pdf$/i, '')
        .trim()
        .slice(0, 150);
      const sheet = {
        id,
        courseId: dto.courseId,
        kind: dto.kind,
        name: title ? title + '.pdf' : stored.originalFilename,
        size: stored.size,
        created: new Date().toISOString(),
      };
      try {
        await this.save(actor, sheet);
      } catch (e) {
        await this.files.remove(stored.storageKey);
        throw e;
      }
      return sheet;
    });
  }
  @Get(':id/file')
  @Header('Cache-Control', 'private, no-store')
  async original(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.lookup(actor, id);
    return new StreamableFile(await this.files.open(id + '.pdf'), {
      type: 'application/pdf',
      disposition: 'attachment; filename="sheet.pdf"',
    });
  }
  @Post(':id/text')
  @RateLimit({ key: 'sheet-extract', maximum: 10, windowSeconds: 3600 })
  @Header('Cache-Control', 'private, no-store')
  async text(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    await this.lookup(actor, id);
    const result = await this.pdf.extract(
      await buffer(await this.files.open(id + '.pdf')),
    );
    if (!result.text.trim())
      throw new BadRequestException(
        'No readable text found. Try a clearer scan.',
      );
    return {
      text: result.text,
      pages: result.pageCount,
      empty: result.emptyPageCount ?? 0,
    };
  }
  @Patch(':id')
  async renameSheet(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RenameSheet,
  ) {
    return this.mutate(actor, async () => {
      const sheet = await this.lookup(actor, id);
      const name = dto.name
        .replace(/[\\/\x00-\x1f]/g, ' ')
        .trim()
        .replace(/\.pdf$/i, '')
        .trim();
      if (!name) throw new BadRequestException('Enter a sheet name.');
      await this.save(actor, { ...sheet, name: name + '.pdf' });
    });
  }
  @Delete(':id')
  async remove(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.mutate(actor, async () => {
      await this.lookup(actor, id);
      await this.files.remove(id + '.pdf');
      await unlink(join(this.folder(actor), id + '.json'));
    });
  }
}
