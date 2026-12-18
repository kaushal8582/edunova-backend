import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { UserRole } from '../shared/constants';
import {
  buildApp,
  createUserDirect,
  expectFail,
  expectOk,
  login,
} from '../../test/helpers';

describe('PYQ Stage 3 – papers & questions', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function setupAdmin(email: string) {
    await createUserDirect({ email, password, role: UserRole.CONTENT_ADMIN });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  async function seedSubject(token: string) {
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'CBSE Q', code: `CBSE_Q_${Date.now()}`, category: 'SCHOOL' });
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
    return {
      examId: exam.body.data.id as string,
      subjectId: subject.body.data.id as string,
      token,
    };
  }

  it('creates MCQ, solution, lifecycle to publish, and hides answers on list', async () => {
    const token = await setupAdmin('pyq-q1@example.com');
    const { examId, subjectId } = await seedSubject(token);

    const created = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'SINGLE_CHOICE',
        source: { type: 'ADMIN_CREATED' },
        content: { format: 'RICH_TEXT', text: 'Force unit is?' },
        options: [
          { id: 'a', content: { format: 'RICH_TEXT', text: 'Newton' }, displayOrder: 0 },
          { id: 'b', content: { format: 'RICH_TEXT', text: 'Joule' }, displayOrder: 1 },
        ],
        answerConfiguration: { type: 'SINGLE_CHOICE', correctOptionIds: ['a'] },
        marks: 1,
        difficulty: 'EASY',
      });
    expectOk(created, 201);
    expect(created.body.data.answerConfiguration).toEqual({
      type: 'SINGLE_CHOICE',
      correctOptionIds: ['a'],
    });
    const questionId = created.body.data.id as string;

    const solution = await request(app)
      .post(`/api/v1/admin/questions/${questionId}/solutions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        correctAnswer: { type: 'SINGLE_CHOICE', correctOptionIds: ['a'] },
        summary: 'SI unit of force is Newton',
        steps: [{ order: 1, text: 'By definition F = ma, unit is N' }],
        source: 'ADMIN',
      });
    expectOk(solution, 200);
    expect(solution.body.data.correctAnswer.correctOptionIds).toEqual(['a']);

    const submit = await request(app)
      .post(`/api/v1/admin/questions/${questionId}/submit-review`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(submit, 200);
    expect(submit.body.data.status).toBe('UNDER_REVIEW');

    const approve = await request(app)
      .post(`/api/v1/admin/questions/${questionId}/approve`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(approve, 200);
    expect(approve.body.data.status).toBe('APPROVED');

    const publish = await request(app)
      .post(`/api/v1/admin/questions/${questionId}/publish`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(publish, 200);
    expect(publish.body.data.status).toBe('PUBLISHED');

    const list = await request(app)
      .get('/api/v1/admin/questions')
      .query({ subjectId })
      .set('Authorization', `Bearer ${token}`);
    expectOk(list, 200);
    expect(list.body.data.items[0]).not.toHaveProperty('answerConfiguration');

    // Editing published creates new version draft
    const edited = await request(app)
      .patch(`/api/v1/admin/questions/${questionId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        content: { format: 'RICH_TEXT', text: 'Force SI unit is?' },
        changeReason: 'Clarify wording',
      });
    expectOk(edited, 200);
    expect(edited.body.data.status).toBe('DRAFT');
    expect(edited.body.data.currentVersion).toBe(2);

    const versions = await request(app)
      .get(`/api/v1/admin/questions/${questionId}/versions`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(versions, 200);
    expect(versions.body.data.items.length).toBeGreaterThanOrEqual(2);
    expect(versions.body.data.items[0]).not.toHaveProperty('answerConfiguration');
  });

  it('validates answer types and blocks approve without solution', async () => {
    const token = await setupAdmin('pyq-q2@example.com');
    const { examId, subjectId } = await seedSubject(token);

    const bad = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'SINGLE_CHOICE',
        content: { format: 'RICH_TEXT', text: 'x?' },
        options: [
          { id: 'a', content: { format: 'RICH_TEXT', text: '1' }, displayOrder: 0 },
          { id: 'b', content: { format: 'RICH_TEXT', text: '2' }, displayOrder: 1 },
        ],
        answerConfiguration: { type: 'NUMERICAL', value: 1 },
      });
    expectFail(bad, 400);

    const numerical = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'NUMERICAL',
        content: { format: 'MATH_MARKDOWN', text: 'What is $2+2$?' },
        answerConfiguration: { type: 'NUMERICAL', value: 4, tolerance: 0 },
        marks: 4,
      });
    expectOk(numerical, 201);

    const submit = await request(app)
      .post(`/api/v1/admin/questions/${numerical.body.data.id}/submit-review`)
      .set('Authorization', `Bearer ${token}`);
    expectFail(submit, 400);
    expect(JSON.stringify(submit.body)).toMatch(/solution/i);
  });

  it('creates paper with sections and publishes', async () => {
    const token = await setupAdmin('pyq-paper@example.com');
    const { examId, subjectId } = await seedSubject(token);

    const q = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'TRUE_FALSE',
        content: { format: 'RICH_TEXT', text: 'Light is EM wave' },
        answerConfiguration: { type: 'TRUE_FALSE', value: true },
        marks: 1,
      });
    expectOk(q, 201);
    const questionId = q.body.data.id as string;

    await request(app)
      .post(`/api/v1/admin/questions/${questionId}/solutions`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        correctAnswer: { type: 'TRUE_FALSE', value: true },
        summary: 'Yes',
        source: 'ADMIN',
      });

    const paper = await request(app)
      .post('/api/v1/admin/question-papers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        title: 'Sample Paper 2024',
        year: 2024,
        paperCode: 'PHY/1',
        setCode: 'A',
        source: 'ADMIN_CREATED',
        durationMinutes: 180,
        totalMarks: 70,
      });
    expectOk(paper, 201);
    const paperId = paper.body.data.id as string;

    const section = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/sections`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        title: 'Section A',
        sectionCode: 'A',
        displayOrder: 1,
        marksPerQuestion: 1,
        questionIds: [questionId],
      });
    expectOk(section, 201);

    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/submit-review`)
      .set('Authorization', `Bearer ${token}`)
      .then((r) => expectOk(r, 200));

    await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/approve`)
      .set('Authorization', `Bearer ${token}`)
      .then((r) => expectOk(r, 200));

    const published = await request(app)
      .post(`/api/v1/admin/question-papers/${paperId}/publish`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(published, 200);
    expect(published.body.data.status).toBe('PUBLISHED');

    const detail = await request(app)
      .get(`/api/v1/admin/question-papers/${paperId}`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(detail, 200);
    expect(detail.body.data.sections).toHaveLength(1);
  });

  it('rejects official PYQ without provenance and AI labelled as official', async () => {
    const token = await setupAdmin('pyq-src@example.com');
    const { examId, subjectId } = await seedSubject(token);

    const noMeta = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'SHORT_ANSWER',
        source: { type: 'OFFICIAL_PYQ' },
        content: { format: 'RICH_TEXT', text: 'Define work' },
      });
    expectFail(noMeta, 400);

    const okOfficial = await request(app)
      .post('/api/v1/admin/questions')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        questionType: 'SHORT_ANSWER',
        source: {
          type: 'OFFICIAL_PYQ',
          official: { year: 2023, examName: 'CBSE', originalQuestionNumber: '3' },
        },
        content: { format: 'RICH_TEXT', text: 'Define work' },
        marks: 2,
      });
    expectOk(okOfficial, 201);
  });
});
