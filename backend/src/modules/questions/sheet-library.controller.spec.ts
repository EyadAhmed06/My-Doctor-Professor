import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AcademicAccessService } from '../academic/academic-access.service';
import { ResourceStorageService } from '../academic/resource-storage.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import { PdfTextExtractionService } from './pdf-text-extraction.service';
import { SheetLibraryController } from './sheet-library.controller';

describe('Private PDF library', () => {
  let app: INestApplication;
  let root: string;
  const courseId = '20000000-0000-4000-8000-000000000001';
  const extract = jest
    .fn()
    .mockResolvedValue({ text: 'Question one', pageCount: 1 });
  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'mdp-library-'));
    const module = await Test.createTestingModule({
      controllers: [SheetLibraryController],
      providers: [
        RolesGuard,
        ResourceStorageService,
        {
          provide: ConfigService,
          useValue: {
            get: (key: string, fallback: unknown) =>
              key === 'FILE_UPLOAD_PATH' ? root : fallback,
          },
        },
        {
          provide: AcademicAccessService,
          useValue: { assertCourseReadable: jest.fn() },
        },
        { provide: PdfTextExtractionService, useValue: { extract } },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue({
        canActivate(ctx: ExecutionContext) {
          const req = ctx
            .switchToHttp()
            .getRequest<{ headers: Record<string, string>; user: unknown }>();
          req.user = {
            userId: req.headers.actor || 'owner',
            role:
              req.headers.actor === 'student'
                ? UserRole.STUDENT
                : UserRole.INSTRUCTOR,
          };
          return true;
        },
      })
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true }),
    );
    await app.init();
  });
  afterAll(async () => {
    await app.close();
    await rm(root, { recursive: true, force: true });
  });
  const api = () => request(app.getHttpServer() as import('node:http').Server);
  const upload = (data: string, rights = 'yes') =>
    api()
      .post('/sheet-library')
      .field('courseId', courseId)
      .field('kind', 'MCQ')
      .field('rights', rights)
      .attach('file', Buffer.from(data), 'heart.pdf');
  it('rejects students, missing permission and false PDF extensions', async () => {
    await api().get('/sheet-library').set('actor', 'student').expect(403);
    await upload('%PDF-1.4', 'no').expect(400);
    await upload('wrong format').expect(400);
  });
  it('isolates originals, conversions and mutations between instructors', async () => {
    const data = '%PDF-1.4\n%%EOF';
    const saved = await upload(data).expect(201);
    const path = '/sheet-library/' + (saved.body as { id: string }).id;
    await api().get('/sheet-library').set('actor', 'other').expect(200, []);
    await api()
      .get(path + '/file')
      .set('actor', 'other')
      .expect(404);
    await api()
      .post(path + '/text')
      .set('actor', 'other')
      .expect(404);
    await api()
      .patch(path)
      .send({ name: 'change' })
      .set('actor', 'other')
      .expect(404);
    await api().delete(path).set('actor', 'other').expect(404);
    expect(extract).not.toHaveBeenCalled();
    await api()
      .get(path + '/file')
      .expect(200)
      .expect('Cache-Control', 'private, no-store');
    await api()
      .post(path + '/text')
      .expect(201, { text: 'Question one', pages: 1, empty: 0 });
    expect(extract).toHaveBeenCalledWith(Buffer.from(data));
    await api().patch(path).send({ name: 'week 1' }).expect(200);
    expect(
      ((await api().get('/sheet-library')).body as { name: string }[])[0].name,
    ).toBe('week 1.pdf');
    await api().delete(path).expect(200);
    await api()
      .get(path + '/file')
      .expect(404);
  });
});
