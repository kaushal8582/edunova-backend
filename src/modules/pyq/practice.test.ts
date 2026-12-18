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

describe('PYQ Stage 7 – practice engine', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function seedPublishedMcq(adminEmail: string) {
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
      .send({ name: 'Practice Exam', code: `PE_${Date.now()}`, category: 'SCHOOL' });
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
        name: 'Mechanics',
      });
    expectOk(chapter, 201);
    const chapterId = chapter.body.data.id as string;

    async function publishMcq(stem: string, correct: string) {
      const q = await request(app)
        .post('/api/v1/admin/questions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          examId,
          subjectId,
          chapterId,
          questionType: 'SINGLE_CHOICE',
          content: { format: 'RICH_TEXT', text: stem },
          options: [
            { id: 'a', content: { format: 'RICH_TEXT', text: 'Wrong' }, displayOrder: 0 },
            { id: 'b', content: { format: 'RICH_TEXT', text: 'Right' }, displayOrder: 1 },
          ],
          answerConfiguration: { type: 'SINGLE_CHOICE', correctOptionIds: [correct] },
          marks: 4,
          negativeMarks: 1,
        });
      expectOk(q, 201);
      const id = q.body.data.id as string;
      await request(app)
        .post(`/api/v1/admin/questions/${id}/solutions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          correctAnswer: { type: 'SINGLE_CHOICE', correctOptionIds: [correct] },
          summary: 'Answer explained',
          source: 'ADMIN',
        })
        .then((r) => expectOk(r, 200));
      await request(app)
        .post(`/api/v1/admin/questions/${id}/submit-review`)
        .set('Authorization', `Bearer ${adminToken}`)
        .then((r) => expectOk(r, 200));
      await request(app)
        .post(`/api/v1/admin/questions/${id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .then((r) => expectOk(r, 200));
      await request(app)
        .post(`/api/v1/admin/questions/${id}/publish`)
        .set('Authorization', `Bearer ${adminToken}`)
        .then((r) => expectOk(r, 200));
      return id;
    }

    const q1 = await publishMcq('Q1 force unit?', 'b');
    const q2 = await publishMcq('Q2 energy unit?', 'b');

    return { examId, subjectId, chapterId, q1, q2, adminToken };
  }

  it('runs chapter practice: autosave, hide keys, grade on submit, block double submit', async () => {
    const { chapterId, q1, q2 } = await seedPublishedMcq('pyq-prac-admin@example.com');
    const student = await registerAndVerify(app, { email: 'pyq-prac-student@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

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
    expect(session.body.data.status).toBe('IN_PROGRESS');
    expect(session.body.data.questions).toHaveLength(2);
    expect(JSON.stringify(session.body)).not.toMatch(/correctOptionIds/);

    const sessionId = session.body.data.id as string;
    const firstQ = session.body.data.questions[0].questionId as string;

    const saved = await request(app)
      .patch(`/api/v1/practice/sessions/${sessionId}/answers/${firstQ}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ answer: { selectedOptionIds: ['b'] }, timeSpentSeconds: 12 });
    expectOk(saved, 200);
    expect(saved.body.data).not.toHaveProperty('isCorrect');

    const mid = await request(app)
      .get(`/api/v1/practice/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(mid, 200);
    expect(mid.body.data.questions.find((q: { questionId: string }) => q.questionId === firstQ)
      .answer.selectedOptionIds).toEqual(['b']);
    expect(JSON.stringify(mid.body)).not.toMatch(/correctOptionIds/);

    // Answer second question wrong
    const secondQ = session.body.data.questions[1].questionId as string;
    await request(app)
      .patch(`/api/v1/practice/sessions/${sessionId}/answers/${secondQ}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ answer: { selectedOptionIds: ['a'] } })
      .then((r) => expectOk(r, 200));

    const result = await request(app)
      .post(`/api/v1/practice/sessions/${sessionId}/submit`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(result, 200);
    expect(result.body.data.status).toBe('EVALUATED');
    expect(result.body.data.correctCount).toBe(1);
    expect(result.body.data.incorrectCount).toBe(1);
    expect(result.body.data.obtainedMarks).toBe(3); // +4 -1
    expect(result.body.data.questions[0]).toHaveProperty('correctAnswer');

    const dup = await request(app)
      .post(`/api/v1/practice/sessions/${sessionId}/submit`)
      .set('Authorization', `Bearer ${token}`);
    expectFail(dup, 409);

    // Other user cannot access
    const other = await registerAndVerify(app, { email: 'pyq-prac-other@example.com' });
    const otherLogin = await login(app, other.email, other.password);
    const denied = await request(app)
      .get(`/api/v1/practice/sessions/${sessionId}`)
      .set('Authorization', `Bearer ${otherLogin.body.data.accessToken}`);
    expectFail(denied, 403);

    void q1;
    void q2;
  });

  it('learning mode returns correctness on save', async () => {
    const { chapterId } = await seedPublishedMcq('pyq-learn-admin@example.com');
    const student = await registerAndVerify(app, { email: 'pyq-learn-student@example.com' });
    const loginRes = await login(app, student.email, student.password);
    const token = loginRes.body.data.accessToken as string;

    const session = await request(app)
      .post('/api/v1/practice/sessions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        testType: 'CHAPTER_PRACTICE',
        mode: 'LEARNING',
        chapterId,
        questionCount: 1,
      });
    expectOk(session, 201);
    const sessionId = session.body.data.id as string;
    const qid = session.body.data.questions[0].questionId as string;

    const saved = await request(app)
      .patch(`/api/v1/practice/sessions/${sessionId}/answers/${qid}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ answer: { selectedOptionIds: ['b'] } });
    expectOk(saved, 200);
    expect(saved.body.data.isCorrect).toBe(true);
    expect(saved.body.data.marksAwarded).toBe(4);
  });
});
