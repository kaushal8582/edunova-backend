import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { UserRole } from '../shared/constants';
import {
  buildApp,
  createUserDirect,
  expectFail,
  expectOk,
  login,
  registerAndVerify,
} from '../../test/helpers';

describe('PYQ Stage 6 – student catalogue', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function contentAdmin(email: string) {
    await createUserDirect({ email, password, role: UserRole.CONTENT_ADMIN });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  async function publishQuestion(adminToken: string) {
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Viewer Exam',
        code: `VE_${Date.now()}`,
        category: 'COMPETITIVE',
      });
    expectOk(exam, 201);
    const examId = exam.body.data.id as string;

    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ examId, name: 'Math', code: 'MATH' });
    expectOk(subject, 201);
    const subjectId = subject.body.data.id as string;

    const q = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId,
        subjectId,
        questionType: 'SINGLE_CHOICE',
        content: { format: 'RICH_TEXT', text: '2 + 2 = ?' },
        options: [
          { id: 'a', content: { format: 'RICH_TEXT', text: '3' }, displayOrder: 0 },
          { id: 'b', content: { format: 'RICH_TEXT', text: '4' }, displayOrder: 1 },
        ],
        answerConfiguration: { type: 'SINGLE_CHOICE', correctOptionIds: ['b'] },
        marks: 1,
      });
    expectOk(q, 201);
    const questionId = q.body.data.id as string;

    await request(app)
      .post(`/api/v1/admin/questions/${questionId}/solutions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        correctAnswer: { type: 'SINGLE_CHOICE', correctOptionIds: ['b'] },
        summary: 'Four',
        source: 'ADMIN',
      })
      .then((r) => expectOk(r, 200));

    await request(app)
      .post(`/api/v1/admin/questions/${questionId}/submit-review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));
    await request(app)
      .post(`/api/v1/admin/questions/${questionId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));
    await request(app)
      .post(`/api/v1/admin/questions/${questionId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));

    const paper = await request(app)
      .post('/api/v1/admin/question-papers')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId,
        subjectId,
        title: 'Published Paper',
        year: 2024,
      });
    expectOk(paper, 201);
    const paperId = paper.body.data.id as string;

    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/sections`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'A', sectionCode: 'A', questionIds: [questionId] })
      .then((r) => expectOk(r, 201));
    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/submit-review`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));
    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));
    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/publish`)
      .set('Authorization', `Bearer ${adminToken}`)
      .then((r) => expectOk(r, 200));

    return { examId, subjectId, questionId, paperId };
  }

  it('lets students browse published content without answer keys', async () => {
    const adminToken = await contentAdmin('pyq-viewer-admin@example.com');
    const { examId, subjectId, questionId, paperId } = await publishQuestion(adminToken);

    const viewer = await registerAndVerify(app, { email: 'pyq-student@example.com' });
    const viewerLogin = await login(app, viewer.email, viewer.password);
    const token = viewerLogin.body.data.accessToken as string;

    const exams = await request(app)
      .get('/api/v1/pyq/exams')
      .set('Authorization', `Bearer ${token}`);
    expectOk(exams, 200);
    expect(exams.body.data.items.some((e: { id: string }) => e.id === examId)).toBe(true);

    const subjects = await request(app)
      .get('/api/v1/pyq/subjects')
      .query({ examId })
      .set('Authorization', `Bearer ${token}`);
    expectOk(subjects, 200);
    expect(subjects.body.data.items[0].id).toBe(subjectId);

    const papers = await request(app)
      .get('/api/v1/pyq/papers')
      .query({ examId })
      .set('Authorization', `Bearer ${token}`);
    expectOk(papers, 200);
    expect(papers.body.data.items.some((p: { id: string }) => p.id === paperId)).toBe(true);

    const paper = await request(app)
      .get(`/api/v1/pyq/papers/${paperId}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(paper, 200);
    expect(paper.body.data.sections[0].questionIds).toContain(questionId);

    const questions = await request(app)
      .get('/api/v1/pyq/questions')
      .query({ subjectId })
      .set('Authorization', `Bearer ${token}`);
    expectOk(questions, 200);
    expect(questions.body.data.items[0]).not.toHaveProperty('answerConfiguration');

    const detail = await request(app)
      .get(`/api/v1/pyq/questions/${questionId}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(detail, 200);
    expect(detail.body.data.options).toHaveLength(2);
    expect(detail.body.data).not.toHaveProperty('answerConfiguration');
    expect(detail.body.data).not.toHaveProperty('solution');
    expect(JSON.stringify(detail.body)).not.toMatch(/correctOptionIds/);
  });

  it('hides draft questions and requires auth', async () => {
    const adminToken = await contentAdmin('pyq-viewer-admin2@example.com');
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Draft Exam', code: `DE_${Date.now()}`, category: 'SCHOOL' });
    expectOk(exam, 201);
    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ examId: exam.body.data.id, name: 'Chem', code: 'CHEM' });
    expectOk(subject, 201);

    const draft = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId: exam.body.data.id,
        subjectId: subject.body.data.id,
        questionType: 'SHORT_ANSWER',
        content: { format: 'RICH_TEXT', text: 'Draft only' },
      });
    expectOk(draft, 201);

    const viewer = await registerAndVerify(app, { email: 'pyq-student2@example.com' });
    const viewerLogin = await login(app, viewer.email, viewer.password);
    const token = viewerLogin.body.data.accessToken as string;

    const list = await request(app)
      .get('/api/v1/pyq/questions')
      .query({ subjectId: subject.body.data.id })
      .set('Authorization', `Bearer ${token}`);
    expectOk(list, 200);
    expect(list.body.data.items).toHaveLength(0);

    const missing = await request(app)
      .get(`/api/v1/pyq/questions/${draft.body.data.id}`)
      .set('Authorization', `Bearer ${token}`);
    expectFail(missing, 404);

    const unauth = await request(app).get('/api/v1/pyq/exams');
    expectFail(unauth, 401);
  });
});
