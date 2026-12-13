import {
  ExecutionContext,
  INestApplication,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { mkdtemp, rm, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';
import { AcademicAccessService } from '../academic/academic-access.service';
import { ResourceStorageService } from '../academic/resource-storage.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UserRole } from '../users/entities/user.entity';
import { PdfTextExtractionService } from './pdf-text-extraction.service';
import { EssayQuestionImportService } from './essay-question-import.service';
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
        {
          provide: EssayQuestionImportService,
          useValue: {
            inspectPdf: jest
              .fn()
              .mockResolvedValue({
                candidates: [
                  {
                    section: 'Heart',
                    block_type: 'CASE',
                    case_number: 1,
                    case_stem: 'Case',
                    question_text: 'What?',
                    question_number: 1,
                    model_answer: 'Answer',
                  },
                ],
              }),
          },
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
      .expect(201)
      .expect((res) => {
        expect(res.body).toMatchObject({
          text: 'Question one',
          output: { format: 'TXT' },
        });
      });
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
  it('stores text, structured drafts and manual versions with their own PDF', async () => {
    const saved = await upload('%PDF-1.4').expect(201);
    const path = '/sheet-library/' + (saved.body as { id: string }).id;
    const text =
      'Lecture 1: Heart\n1) Which chamber receives blood?\nA) First\nB) Second\nC) Third\nD) Fourth\nE) Fifth\nAnswer Key\n1-B';
    extract.mockResolvedValue({
      text,
      pageCount: 1,
      pages: [{ page: 1, text }],
    });
    await api()
      .post(path + '/convert')
      .send({ format: 'MCQ', rights: false })
      .expect(400);
    await api()
      .post(path + '/convert')
      .send({ format: 'MCQ', rights: true })
      .set('actor', 'other')
      .expect(404);
    const mcq = await api()
      .post(path + '/convert')
      .send({ format: 'MCQ', rights: true })
      .expect(201);
    const url = path + '/outputs/' + (mcq.body as { id: string }).id;
    const data = await api().get(url).expect(200);
    expect(data.body).toMatchObject({
      questions: [
        {
          options: expect.arrayContaining([
            { label: 'B', option_text: 'Second', is_correct: true },
          ]),
        },
      ],
    });
    await api().get(url).set('actor', 'other').expect(404);
    await api().delete(url).set('actor', 'other').expect(404);
    await api()
      .post(path + '/convert')
      .send({ format: 'Document', rights: true })
      .expect(201);
    await api()
      .post(path + '/convert')
      .send({ format: 'Essay', rights: true })
      .expect(201);
    await api()
      .post(path + '/text')
      .expect(201);
    await api()
      .post(path + '/outputs')
      .attach('file', Buffer.from('invalid'), 'bad.json')
      .expect(400);
    await api()
      .post(path + '/outputs')
      .attach('file', Buffer.from('{"questions":[]}'), 'edited.json')
      .expect(201);
    await api()
      .post(path + '/outputs')
      .attach('file', Buffer.from('manual'), 'edited.txt')
      .expect(201);
    const rows = (await api().get('/sheet-library')).body as {
      outputs: { format: string; id: string }[];
    }[];
    expect(rows[0].outputs.map((o) => o.format)).toEqual([
      'TXT',
      'MCQ',
      'TXT',
      'Essay',
      'Document',
      'MCQ',
    ]);
    await api()
      .get(path + '/outputs/' + rows[0].outputs[0].id)
      .expect(200, 'manual');
    await api().delete(url).expect(200);
    await api().get(url).expect(404);
    await api()
      .get(path + '/file')
      .expect(200);
    await api().delete(path).expect(200);
    expect(await readdir(root, { recursive: true })).not.toEqual(
      expect.arrayContaining([expect.stringMatching(/\.data$/)]),
    );
  });
});
