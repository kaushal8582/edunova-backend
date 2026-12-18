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
import { applyAttemptStats } from './services/analytics.service';
import { TestAttempt } from './models/test-attempt.model';

describe('PYQ Stage 8 – bookmarks, reports, analytics', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function seedPublishedWithTopic(adminEmail: string) {
    await createUserDirect({
      email: adminEmail,
      password,
      role: UserRole.CONTENT_ADMIN,
    });
    const adminLogin = await login(app, adminEmail, password);
    const adminToken = adminLogin.body.data.accessToken as string;

    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Analytics Exam', code: `AE_${Date.now()}`, category: 'SCHOOL' });
    expectOk(exam, 201);
    const examId = exam.body.data.id as string;

    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ examId, name: 'Physics', code: 'PHY' });
    expectOk(subject, 201);
    const subjectId = subject.body.data.id as string;

    const syllabus = await request(app)
      .post('/api/v1/admin/syllabi')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId,
        subjectId,
        name: 'Syllabus',
        version: '1',
        status: 'ACTIVE',
      });
    expectOk(syllabus, 201);

    const chapter = await request(app)
      .post('/api/v1/admin/pyq/chapters')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId,
        syllabusId: syllabus.body.data.id,
        subjectId,
        name: 'Waves',
      });
    expectOk(chapter, 201);
    const chapterId = chapter.body.data.id as string;

    const topic = await request(app)
      .post('/api/v1/admin/pyq/topics')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        examId,
        syllabusId: syllabus.body.data.id,
        subjectId,
        chapterId,
        name: 'Sound waves',
      });
    expectOk(topic, 201);
    const topicId = topic.body.data.id as string;

    async function publish(stem: string) {
      const q = await request(app)
        .post('/api/v1/admin/questions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          examId,
          subjectId,
          chapterId,
          topicIds: [topicId],
          questionType: 'SINGLE_CHOICE',
          content: { format: 'RICH_TEXT', text: stem },
          options: [
            { id: 'a', content: { format: 'RICH_TEXT', text: 'A' }, displayOrder: 0 },
            { id: 'b', content: { format: 'RICH_TEXT', text: 'B' }, displayOrder: 1 },
          ],
          answerConfiguration: { type: 'SINGLE_CHOICE', correctOptionIds: ['b'] },
          marks: 1,
          negativeMarks: 0,
        });
      expectOk(q, 201);
      const id = q.body.data.id as string;
      await request(app)
        .post(`/api/v1/admin/questions/${id}/solutions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          correctAnswer: { type: 'SINGLE_CHOICE', correctOptionIds: ['b'] },
          summary: 'ok',
          source: 'ADMIN',
        })
        .then((r) => expectOk(r, 200));
      for (const action of ['submit-review', 'approve', 'publish'] as const) {
        await request(app)
          .post(`/api/v1/admin/questions/${id}/${action}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .then((r) => expectOk(r, 200));
      }
      return id;
    }

    const q1 = await publish('Wave Q1');
    const q2 = await publish('Wave Q2');
    return { chapterId, topicId, q1, q2, adminToken };
  }

  it('bookmarks and reports a published question', async () => {
    const { q1 } = await seedPublishedWithTopic('pyq-me-admin1@example.com');
    const student = await registerAndVerify(app, { email: 'pyq-me-student1@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

    const added = await request(app)
      .post('/api/v1/me/pyq/bookmarks')
      .set('Authorization', `Bearer ${token}`)
      .send({ questionId: q1, note: 'revise later' });
    expectOk(added, 201);

    const dup = await request(app)
      .post('/api/v1/me/pyq/bookmarks')
      .set('Authorization', `Bearer ${token}`)
      .send({ questionId: q1 });
    expectFail(dup, 409);

    const list = await request(app)
      .get('/api/v1/me/pyq/bookmarks')
      .set('Authorization', `Bearer ${token}`);
    expectOk(list, 200);
    expect(list.body.data.items).toHaveLength(1);
    expect(list.body.data.items[0].question.id).toBe(q1);

    const report = await request(app)
      .post(`/api/v1/me/questions/${q1}/report`)
      .set('Authorization', `Bearer ${token}`)
      .send({ reason: 'TYPO', description: 'Missing unit' });
    expectOk(report, 201);
    expect(report.body.data.status).toBe('OPEN');

    const removed = await request(app)
      .delete(`/api/v1/me/pyq/bookmarks/${q1}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(removed, 200);
  });

  it('updates performance after practice and is idempotent on stats', async () => {
    const { chapterId, topicId, q1, q2 } = await seedPublishedWithTopic(
      'pyq-me-admin2@example.com'
    );
    const student = await registerAndVerify(app, { email: 'pyq-me-student2@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

    // Two sessions so weak-topic has >= 2 attempts
    for (let i = 0; i < 2; i += 1) {
      const session = await request(app)
        .post('/api/v1/practice/sessions')
        .set('Authorization', `Bearer ${token}`)
        .send({
          testType: 'CHAPTER_PRACTICE',
          mode: 'EXAM',
          chapterId,
          questionCount: 2,
        });
      expectOk(session, 201);
      const sessionId = session.body.data.id as string;

      for (const q of session.body.data.questions) {
        // Intentionally wrong to lower accuracy
        await request(app)
          .patch(`/api/v1/practice/sessions/${sessionId}/answers/${q.questionId}`)
          .set('Authorization', `Bearer ${token}`)
          .send({ answer: { selectedOptionIds: ['a'] }, timeSpentSeconds: 5 })
          .then((r) => expectOk(r, 200));
      }

      const submitted = await request(app)
        .post(`/api/v1/practice/sessions/${sessionId}/submit`)
        .set('Authorization', `Bearer ${token}`);
      expectOk(submitted, 200);

      // Second apply should no-op
      await applyAttemptStats(sessionId);
      const attempt = await TestAttempt.findById(sessionId).lean();
      expect(attempt?.statsApplied).toBe(true);
    }

    const perf = await request(app)
      .get('/api/v1/me/pyq/performance')
      .set('Authorization', `Bearer ${token}`);
    expectOk(perf, 200);
    expect(perf.body.data.summary.sessionsCompleted).toBe(2);
    expect(perf.body.data.summary.incorrectAttempts).toBeGreaterThan(0);
    expect(perf.body.data.subjectPerformance.length).toBeGreaterThan(0);

    const weak = await request(app)
      .get('/api/v1/me/pyq/weak-topics')
      .set('Authorization', `Bearer ${token}`);
    expectOk(weak, 200);
    expect(weak.body.data.items.some((t: { topicId: string }) => t.topicId === topicId)).toBe(
      true
    );

    const history = await request(app)
      .get('/api/v1/me/pyq/history')
      .set('Authorization', `Bearer ${token}`);
    expectOk(history, 200);
    expect(history.body.data.items).toHaveLength(2);

    void q1;
    void q2;
  });
});
