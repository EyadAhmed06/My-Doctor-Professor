import { parseCanonicalMcqDocument } from './canonical-mcq-parser';
import { EssayQuestionImportService } from './essay-question-import.service';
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
  rm,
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
class ConvertSheet {
  @IsIn(['MCQ', 'Essay', 'Document']) format!: 'MCQ' | 'Essay' | 'Document';
  @Equals(true) rights!: boolean;
}
type Output = {
  id: string;
  format: 'TXT' | 'MCQ' | 'Essay' | 'Document';
  source: 'conversion' | 'upload';
  size: number;
  created: string;
  warning?: string;
};
type Sheet = {
  outputs?: Output[];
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
    private essays: EssayQuestionImportService,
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
      await this.checkSpace(actor, file.size);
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
  private async checkSpace(actor: AuthenticatedUser, bytes: number) {
    const existing = await this.list(actor);
    const used = existing.reduce(
      (sum, s) =>
        sum + s.size + (s.outputs ?? []).reduce((n, o) => n + o.size, 0),
      0,
    );
    if (used + bytes > 5 * 1024 ** 3)
      throw new BadRequestException(
        'Your 5 GB library is full. Remove an unused file first.',
      );
  }

  private async attach(
    actor: AuthenticatedUser,
    id: string,
    format: Output['format'],
    source: Output['source'],
    content: string,
    warning?: string,
  ) {
    return this.mutate(actor, async () => {
      const sheet = await this.lookup(actor, id);
      const size = Buffer.byteLength(content);
      await this.checkSpace(actor, size);
      const output: Output = {
        id: randomUUID(),
        format,
        source,
        size,
        created: new Date().toISOString(),
        warning,
      };
      const path = join(this.folder(actor), output.id + '.data');
      await writeFile(path, content, { flag: 'wx', mode: 0o600 });
      try {
        await this.save(actor, {
          ...sheet,
          outputs: [output, ...(sheet.outputs ?? [])],
        });
      } catch (e) {
        await unlink(path);
        throw e;
      }
      return output;
    });
  }

  @Post(':id/convert')
  @RateLimit({ key: 'sheet-json', maximum: 10, windowSeconds: 3600 })
  @Header('Cache-Control', 'private, no-store')
  async convert(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConvertSheet,
  ) {
    const sheet = await this.lookup(actor, id);
    const bytes = await buffer(await this.files.open(id + '.pdf'));
    if (dto.format === 'Essay') {
      const parsed = await this.essays.inspectPdf(true, {
        originalname: sheet.name,
        mimetype: 'application/pdf',
        size: bytes.length,
        buffer: bytes,
      });
      if (!parsed.candidates.length)
        throw new BadRequestException(
          'No essay questions detected. Try extracting text or reviewing the original PDF.',
        );
      const sections = new Map<
        string,
        {
          type: string;
          number: number;
          title: string;
          stem: string;
          questions: object[];
        }
      >();
      for (const item of parsed.candidates) {
        const key = JSON.stringify([
          item.block_type,
          item.case_number,
          item.section,
          item.case_stem,
        ]);
        if (!sections.has(key))
          sections.set(key, {
            type: item.block_type || 'LECTURE',
            number: item.case_number,
            title: item.section.replace(/^Lecture \d+: /, ''),
            stem: item.case_stem,
            questions: [],
          });
        sections
          .get(key)!
          .questions.push({
            question_number: item.question_number,
            question_text: item.question_text,
            model_answer: item.model_answer,
          });
      }
      return this.attach(
        actor,
        id,
        'Essay',
        'conversion',
        JSON.stringify({ sections: [...sections.values()] }, null, 2),
        parsed.candidates.some((c) => !c.model_answer)
          ? 'Some model answers are missing. Review the original.'
          : undefined,
      );
    }
    const pdf = await this.pdf.extract(bytes);
    if (!pdf.text.trim())
      throw new BadRequestException(
        'No readable text found. Try a clearer scan.',
      );
    if (dto.format === 'Document') {
      return this.attach(
        actor,
        id,
        'Document',
        'conversion',
        JSON.stringify(
          { pages: pdf.pages.map(({ page, text }) => ({ page, text })) },
          null,
          2,
        ),
      );
    }
    const parsed = parseCanonicalMcqDocument(pdf);
    if (!parsed.questions.length)
      throw new BadRequestException(
        'No MCQs detected. Try document JSON or review the original PDF.',
      );
    const questions = parsed.questions.map((q) => ({
      question_text: q.questionText,
      source_section: q.sourceSection,
      source_page: q.sourcePage,
      explanation: q.explanation,
      options: q.options.map((o) => ({
        label: o.label,
        option_text: o.text,
        is_correct: o.label === q.correctLabel,
      })),
    }));
    const incomplete =
      !parsed.isStructurallyComplete ||
      questions.some(
        (q) =>
          q.options.length < 4 ||
          q.options.length > 5 ||
          q.options.filter((o) => o.is_correct).length !== 1,
      );
    return this.attach(
      actor,
      id,
      'MCQ',
      'conversion',
      JSON.stringify({ questions }, null, 2),
      incomplete
        ? 'Check missing questions, choices and answer keys against the PDF before importing.'
        : undefined,
    );
  }

  @Post(':id/outputs')
  @RateLimit({ key: 'sheet-output-save', maximum: 60, windowSeconds: 3600 })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024, files: 1 },
    }),
  )
  async uploadOutput(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedResourceFile,
  ) {
    await this.lookup(actor, id);
    if (!file?.buffer.length || !/\.(json|txt)$/i.test(file.originalname))
      throw new BadRequestException('Choose a JSON or TXT file.');
    let content: string;
    try {
      content = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
    } catch {
      throw new BadRequestException('Use UTF-8 text.');
    }
    if (!content.trim() || content.includes('\0'))
      throw new BadRequestException('Choose a non-empty text file.');
    if (/\.txt$/i.test(file.originalname))
      return this.attach(actor, id, 'TXT', 'upload', content);
    let value: unknown;
    try {
      value = JSON.parse(content);
    } catch {
      throw new BadRequestException(
        'Invalid JSON. Check the file and try again.',
      );
    }
    if (!value || typeof value !== 'object')
      throw new BadRequestException('Expected a JSON object or array.');
    const format =
      'questions' in value ? 'MCQ' : 'sections' in value ? 'Essay' : 'Document';
    return this.attach(actor, id, format, 'upload', content);
  }

  @Get(':id/outputs/:outputId')
  @Header('Cache-Control', 'private, no-store')
  async readOutput(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('outputId', ParseUUIDPipe) outputId: string,
  ) {
    const sheet = await this.lookup(actor, id);
    const output = sheet.outputs?.find((item) => item.id === outputId);
    if (!output) throw new NotFoundException('File not found');
    const txt = output.format === 'TXT';
    return new StreamableFile(
      await readFile(join(this.folder(actor), output.id + '.data')),
      {
        type: txt ? 'text/plain; charset=utf-8' : 'application/json',
        disposition: txt
          ? 'attachment; filename="sheet.txt"'
          : 'attachment; filename="sheet.json"',
      },
    );
  }

  @Delete(':id/outputs/:outputId')
  async removeOutput(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('outputId', ParseUUIDPipe) outputId: string,
  ) {
    return this.mutate(actor, async () => {
      const sheet = await this.lookup(actor, id);
      const output = sheet.outputs?.find((item) => item.id === outputId);
      if (!output) throw new NotFoundException('File not found');
      await this.save(actor, {
        ...sheet,
        outputs: sheet.outputs?.filter((o) => o.id !== outputId),
      });
      await rm(join(this.folder(actor), output.id + '.data'), { force: true });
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
      output: await this.attach(actor, id, 'TXT', 'conversion', result.text),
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
      const sheet = await this.lookup(actor, id);
      for (const item of sheet.outputs ?? [])
        await rm(join(this.folder(actor), item.id + '.data'), { force: true });
      await this.files.remove(id + '.pdf');
      await unlink(join(this.folder(actor), id + '.json'));
    });
  }
}
