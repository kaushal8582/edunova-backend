import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { UserRole } from '../shared/constants';
import {
  getObjectStorage,
  LocalObjectStorage,
  setObjectStorage,
} from '../../infrastructure/storage';
import {
  buildApp,
  createUserDirect,
  expectFail,
  expectOk,
  login,
} from '../../test/helpers';
import { RegexQuestionBoundaryExtractor } from './extractors/question-boundary.extractor';
import { HeuristicQuestionStructurer } from './extractors/question-structurer';

describe('PYQ Stage 4 – question import', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function adminToken(email: string) {
    await createUserDirect({ email, password, role: UserRole.CONTENT_ADMIN });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  async function seedPaper(token: string) {
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Import Exam',
        code: `IMP_${Date.now()}`,
        category: 'SCHOOL',
      });
    expectOk(exam, 201);
    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId: exam.body.data.id,
        name: 'Physics',
        code: 'PHY',
      });
    expectOk(subject, 201);
    const paper = await request(app)
      .post('/api/v1/admin/question-papers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId: exam.body.data.id,
        subjectId: subject.body.data.id,
        title: 'Import Paper 2024',
        year: 2024,
      });
    expectOk(paper, 201);
    return {
      examId: exam.body.data.id as string,
      subjectId: subject.body.data.id as string,
      paperId: paper.body.data.id as string,
    };
  }

  it('extracts MCQ blocks from sample text without inventing answers', () => {
    const text = `Q1. What is 2+2?
(a) 3
(b) 4
(c) 5
(d) 6

Q2. Capital of France?
(a) Berlin
(b) Paris`;
    const blocks = new RegexQuestionBoundaryExtractor().extractBlocks(text);
    expect(blocks).toHaveLength(2);
    const structured = new HeuristicQuestionStructurer().structure(blocks[0]!);
    expect(structured.questionType).toBe('SINGLE_CHOICE');
    expect(structured.options.map((o) => o.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(structured.answerConfiguration).toBeUndefined();
  });

  it('imports image via signed upload flow and creates draft questions', async () => {
    setObjectStorage(new LocalObjectStorage(`${process.cwd()}/.storage-test-pyq`));
    const token = await adminToken('pyq-import1@example.com');
    const { paperId } = await seedPaper(token);

    const urls = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/import/upload-urls`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [
          {
            type: 'IMAGE',
            originalFileName: 'page1.png',
            mimeType: 'image/png',
            sizeBytes: 1200,
          },
        ],
      });
    expectOk(urls, 201);
    const jobId = urls.body.data.job.id as string;
    const upload = urls.body.data.uploads[0];
    expect(upload.storageKey).toBeTruthy();

    // Simulate client PUT
    const storage = getObjectStorage();
    await storage.putObject({
      key: upload.storageKey,
      body: Buffer.from('fake-png-bytes'),
      contentType: 'image/png',
    });

    const completed = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/import/complete`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        jobId,
        files: [{ fileId: upload.fileId, storageKey: upload.storageKey }],
      });
    expectOk(completed, 200);
    expect(completed.body.data.status).toBe('AWAITING_REVIEW');
    expect(completed.body.data.extractedQuestionIds.length).toBeGreaterThanOrEqual(1);

    const questions = await request(app)
      .get(`/api/v1/admin/question-imports/${jobId}/questions`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(questions, 200);
    expect(questions.body.data.items.length).toBeGreaterThanOrEqual(1);
    expect(questions.body.data.items[0].status).toBe('DRAFT');
    expect(questions.body.data.items[0].source.type).toBe('IMPORTED');
    expect(questions.body.data.items[0].answerConfiguration).toBeNull();

    const qid = questions.body.data.items[0].id as string;
    const patched = await request(app)
      .patch(`/api/v1/admin/question-imports/${jobId}/questions/${qid}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: {
          format: 'RICH_TEXT',
          text: 'Corrected stem: SI unit of force?',
        },
      });
    expectOk(patched, 200);

    const done = await request(app)
      .post(`/api/v1/admin/question-imports/${jobId}/complete-review`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(done, 200);
    expect(done.body.data.status).toBe('COMPLETED');
  });

  it('rejects invalid import files and supports retry after start', async () => {
    setObjectStorage(new LocalObjectStorage(`${process.cwd()}/.storage-test-pyq`));
    const token = await adminToken('pyq-import2@example.com');
    const { paperId } = await seedPaper(token);

    const bad = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/import/upload-urls`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [
          {
            type: 'IMAGE',
            originalFileName: 'x.gif',
            mimeType: 'image/gif',
            sizeBytes: 100,
          },
        ],
      });
    expectFail(bad, 400);

    const storage = getObjectStorage();
    const key = `pyq/papers/${paperId}/imports/manual/page.png`;
    await storage.putObject({
      key,
      body: Buffer.from('img'),
      contentType: 'image/png',
    });

    const started = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/import`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        files: [
          {
            type: 'IMAGE',
            originalFileName: 'page.png',
            mimeType: 'image/png',
            sizeBytes: 3,
            storageKey: key,
          },
        ],
      });
    expectOk(started, 201);
    expect(started.body.data.status).toBe('AWAITING_REVIEW');
    const jobId = started.body.data.id as string;

    const retried = await request(app)
      .post(`/api/v1/admin/question-imports/${jobId}/retry`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(retried, 200);
    expect(['AWAITING_REVIEW', 'QUEUED', 'PROCESSING', 'COMPLETED']).toContain(
      retried.body.data.status
    );
  });
});
