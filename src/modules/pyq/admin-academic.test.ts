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

describe('PYQ Stage 2 – admin academic structure', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function adminToken(email: string, role: typeof UserRole[keyof typeof UserRole]) {
    await createUserDirect({ email, password, role });
    const res = await login(app, email, password);
    return res.body.data.accessToken as string;
  }

  it('creates exam → level → subject → syllabus → chapter → topic and returns structure', async () => {
    const token = await adminToken('pyq-super@example.com', UserRole.SUPER_ADMIN);

    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'CBSE',
        code: 'CBSE',
        category: 'SCHOOL',
        conductingOrganization: 'CBSE',
      });
    expectOk(exam, 201);
    expect(exam.body.data.slug).toBe('cbse');
    const examId = exam.body.data.id as string;

    const level = await request(app)
      .post('/api/v1/admin/academic-levels')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        name: 'Class 12',
        code: 'CLASS_12',
        levelType: 'CLASS',
        displayOrder: 12,
      });
    expectOk(level, 201);
    const levelId = level.body.data.id as string;

    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        name: 'Physics',
        code: 'PHY',
      });
    expectOk(subject, 201);
    const subjectId = subject.body.data.id as string;

    // Same subject name under another exam is allowed
    const jee = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'JEE Main', code: 'JEE_MAIN', category: 'COMPETITIVE' });
    expectOk(jee, 201);
    const jeePhy = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ examId: jee.body.data.id, name: 'Physics', code: 'PHY' });
    expectOk(jeePhy, 201);

    const syllabus = await request(app)
      .post('/api/v1/admin/syllabi')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        academicLevelId: levelId,
        subjectId,
        name: 'CBSE Class 12 Physics 2025',
        version: '2025',
        status: 'ACTIVE',
      });
    expectOk(syllabus, 201);
    const syllabusId = syllabus.body.data.id as string;

    const chapter = await request(app)
      .post('/api/v1/admin/pyq/chapters')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        syllabusId,
        subjectId,
        name: 'Electrostatics',
        chapterNumber: 1,
      });
    expectOk(chapter, 201);
    const chapterId = chapter.body.data.id as string;

    const topic = await request(app)
      .post('/api/v1/admin/pyq/topics')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        syllabusId,
        subjectId,
        chapterId,
        name: "Coulomb's Law",
      });
    expectOk(topic, 201);

    const tree = await request(app)
      .get('/api/v1/admin/academic-structure')
      .query({ examId })
      .set('Authorization', `Bearer ${token}`);
    expectOk(tree, 200);
    expect(tree.body.data.subjects).toHaveLength(1);
    expect(tree.body.data.syllabi[0].chapters).toHaveLength(1);
    expect(tree.body.data.syllabi[0].chapters[0].topics).toHaveLength(1);
    expect(tree.body.data.academicLevels).toHaveLength(1);
  });

  it('rejects cross-exam syllabus/subject references', async () => {
    const token = await adminToken('pyq-cross@example.com', UserRole.CONTENT_ADMIN);

    const a = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Exam A', code: 'EX_A', category: 'SCHOOL' });
    expectOk(a, 201);
    const b = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Exam B', code: 'EX_B', category: 'COMPETITIVE' });
    expectOk(b, 201);

    const subjectB = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ examId: b.body.data.id, name: 'Math', code: 'MATH' });
    expectOk(subjectB, 201);

    const bad = await request(app)
      .post('/api/v1/admin/syllabi')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId: a.body.data.id,
        subjectId: subjectB.body.data.id,
        name: 'Cross exam syllabus',
        version: '1',
      });
    expectFail(bad, 400);
  });

  it('prevents circular chapter hierarchy', async () => {
    const token = await adminToken('pyq-cycle@example.com', UserRole.CONTENT_ADMIN);

    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Cycle Exam', code: 'CYC', category: 'SCHOOL' });
    expectOk(exam, 201);
    const examId = exam.body.data.id as string;

    const subject = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ examId, name: 'Chem', code: 'CHEM' });
    expectOk(subject, 201);
    const subjectId = subject.body.data.id as string;

    const syllabus = await request(app)
      .post('/api/v1/admin/syllabi')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        subjectId,
        name: 'Syllabus',
        version: '1',
      });
    expectOk(syllabus, 201);
    const syllabusId = syllabus.body.data.id as string;

    const parent = await request(app)
      .post('/api/v1/admin/pyq/chapters')
      .set('Authorization', `Bearer ${token}`)
      .send({ examId, syllabusId, subjectId, name: 'Unit 1' });
    expectOk(parent, 201);
    const parentId = parent.body.data.id as string;

    const child = await request(app)
      .post('/api/v1/admin/pyq/chapters')
      .set('Authorization', `Bearer ${token}`)
      .send({
        examId,
        syllabusId,
        subjectId,
        name: 'Unit 1.1',
        parentChapterId: parentId,
      });
    expectOk(child, 201);

    const cycle = await request(app)
      .patch(`/api/v1/admin/pyq/chapters/${parentId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ parentChapterId: child.body.data.id });
    expectFail(cycle, 400);
    expect(String(cycle.body.message)).toMatch(/circular/i);
  });

  it('enforces permissions: viewer denied, support read-only', async () => {
    const contentToken = await adminToken('pyq-content@example.com', UserRole.CONTENT_ADMIN);
    const supportToken = await adminToken('pyq-support@example.com', UserRole.SUPPORT_ADMIN);

    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${contentToken}`)
      .send({ name: 'NEET', code: 'NEET', category: 'COMPETITIVE' });
    expectOk(exam, 201);

    const supportList = await request(app)
      .get('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${supportToken}`);
    expectOk(supportList, 200);

    const supportWrite = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${supportToken}`)
      .send({ name: 'Nope', code: 'NOPE', category: 'SCHOOL' });
    expectFail(supportWrite, 403);

    const viewer = await registerAndVerify(app, { email: 'pyq-viewer@example.com' });
    const viewerLogin = await login(app, viewer.email, viewer.password);
    const denied = await request(app)
      .get('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${viewerLogin.body.data.accessToken}`);
    expectFail(denied, 403);
  });

  it('archives exam via archive endpoint', async () => {
    const token = await adminToken('pyq-archive@example.com', UserRole.CONTENT_ADMIN);
    const exam = await request(app)
      .post('/api/v1/admin/exams')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'ICSE', code: 'ICSE', category: 'SCHOOL' });
    expectOk(exam, 201);

    const archived = await request(app)
      .post(`/api/v1/admin/exams/${exam.body.data.id}/archive`)
      .set('Authorization', `Bearer ${token}`);
    expectOk(archived, 200);
    expect(archived.body.data.status).toBe('INACTIVE');
  });
});
