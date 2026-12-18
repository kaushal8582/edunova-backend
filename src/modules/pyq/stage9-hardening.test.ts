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

describe('PYQ Stage 9 – auth, privacy, report review', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function contentAdmin(email: string) {
    await createUserDirect({ email, password, role: UserRole.CONTENT_ADMIN });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  async function supportAdmin(email: string) {
    await createUserDirect({ email, password, role: UserRole.SUPPORT_ADMIN });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  async function publishQuestion(adminToken: string) {
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'S9 Exam',
        code: `S9_${Date.now()}`,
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
        content: { format: 'RICH_TEXT', text: '3 + 1 = ?' },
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

    for (const action of ['submit-review', 'approve', 'publish'] as const) {
      await request(app)
        .post(`/api/v1/admin/questions/${questionId}/${action}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .then((r) => expectOk(r, 200));
    }

    return { examId, subjectId, questionId };
  }

  it('blocks unauthenticated catalogue/practice; viewers cannot hit admin', async () => {
    expectFail(await request(app).get('/api/v1/pyq/exams'), 401);

    expectFail(
      await request(app)
        .post('/api/v1/practice/sessions')
        .send({
          testType: 'CHAPTER_PRACTICE',
          mode: 'EXAM',
          chapterId: '000000000000000000000000',
          questionCount: 1,
        }),
      401
    );

    const student = await registerAndVerify(app, { email: 'pyq-s9-viewer@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

    expectFail(
      await request(app)
        .get('/api/v1/admin/questions')
        .set('Authorization', `Bearer ${token}`),
      403
    );
    expectFail(
      await request(app)
        .get('/api/v1/admin/question-reports')
        .set('Authorization', `Bearer ${token}`),
      403
    );
  });

  it('never leaks answer keys on published catalogue detail', async () => {
    const adminToken = await contentAdmin('pyq-s9-admin1@example.com');
    const { questionId } = await publishQuestion(adminToken);

    const student = await registerAndVerify(app, { email: 'pyq-s9-student1@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

    const detail = await request(app)
      .get(`/api/v1/pyq/questions/${questionId}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(detail, 200);
    expect(detail.body.data).not.toHaveProperty('answerConfiguration');
    expect(detail.body.data).not.toHaveProperty('solution');
    expect(JSON.stringify(detail.body)).not.toMatch(/correctOptionIds/);
  });

  it('support can list reports; content can resolve; student cannot review', async () => {
    const adminToken = await contentAdmin('pyq-s9-admin2@example.com');
    const { questionId } = await publishQuestion(adminToken);

    const student = await registerAndVerify(app, { email: 'pyq-s9-student2@example.com' });
    const studentLogin = await login(app, student.email, student.password);
    const studentToken = studentLogin.body.data.accessToken as string;

    const filed = await request(app)
      .post(`/api/v1/me/questions/${questionId}/report`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ reason: 'TYPO', description: 'Unit missing' });
    expectOk(filed, 201);
    const reportId = filed.body.data.id as string;

    const supportToken = await supportAdmin('pyq-s9-support@example.com');
    const listed = await request(app)
      .get('/api/v1/admin/question-reports')
      .query({ status: 'OPEN' })
      .set('Authorization', `Bearer ${supportToken}`);
    expectOk(listed, 200);
    expect(listed.body.data.items.some((r: { id: string }) => r.id === reportId)).toBe(true);

    expectFail(
      await request(app)
        .patch(`/api/v1/admin/question-reports/${reportId}`)
        .set('Authorization', `Bearer ${supportToken}`)
        .send({ status: 'RESOLVED', reviewNote: 'Fixed' }),
      403
    );

    expectFail(
      await request(app)
        .patch(`/api/v1/admin/question-reports/${reportId}`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ status: 'RESOLVED' }),
      403
    );

    const resolved = await request(app)
      .patch(`/api/v1/admin/question-reports/${reportId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'RESOLVED', reviewNote: 'Corrected in v2' });
    expectOk(resolved, 200);
    expect(resolved.body.data.status).toBe('RESOLVED');
    expect(resolved.body.data.reviewNote).toBe('Corrected in v2');

    expectFail(
      await request(app)
        .patch(`/api/v1/admin/question-reports/${reportId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'DISMISSED' }),
      409
    );
  });
});
