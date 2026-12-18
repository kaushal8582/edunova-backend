import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { Types } from 'mongoose';
import { UserRole } from '../shared/constants';
import { UserProfile } from '../users/models/user-profile.model';
import {
  AcademicLevel,
  EducationCategory,
  Exam,
  ExamAuthority,
  PyqSubject,
  QuestionPaper,
} from './models';
import { migratePyqToV2 } from './migrations/migrate-pyq-v2';
import {
  buildApp,
  createUserDirect,
  expectFail,
  expectOk,
  login,
} from '../../test/helpers';

const VALID_PDF_BUFFER = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [] /Count 0 >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
  'utf-8'
);

describe('PYQ v2 – End-to-End Academic Structure, PDF Upload, Isolation & Migration', () => {
  const app = buildApp();
  const password = 'Str0ng!Pass';

  async function issueToken(email: string, role: (typeof UserRole)[keyof typeof UserRole]) {
    const user = await createUserDirect({ email, password, role });
    const res = await login(app, email, password);
    expectOk(res, 200);
    return {
      userId: String(user._id),
      token: res.body.data.accessToken as string,
    };
  }

  async function getCategoryIds(adminToken: string) {
    const res = await request(app)
      .get('/api/v1/admin/education-categories?limit=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expectOk(res, 200);
    const items = res.body.data.items as { id: string; name: string }[];
    const byName = Object.fromEntries(items.map((c) => [c.name, c.id]));
    return byName as Record<'SCHOOL' | 'COLLEGE' | 'PROFESSIONAL' | 'COMPETITIVE', string>;
  }

  it('enforces admin RBAC and blocks students from academic management & PDF uploads', async () => {
    const admin = await issueToken('v2-rbac-admin@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('v2-rbac-student@example.com', UserRole.VIEWER);
    const cats = await getCategoryIds(admin.token);

    // Student cannot manage academic structure
    const createAuth = await request(app)
      .post('/api/v1/admin/exam-authorities')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ name: 'CBSE', shortName: 'CBSE', type: 'SCHOOL_BOARD' });
    expectFail(createAuth, 403);

    // Student cannot upload PYQ PDFs
    const upload = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${student.token}`)
      .field('title', 'Unauthorized Upload')
      .field('educationCategoryId', cats.SCHOOL)
      .field('paperYear', '2025')
      .attach('file', VALID_PDF_BUFFER, { filename: 'paper.pdf', contentType: 'application/pdf' });
    expectFail(upload, 403);

    // Unauthenticated student cannot access /api/v1/pyqs
    const unauth = await request(app).get('/api/v1/pyqs');
    expectFail(unauth, 401);
  });

  it('runs complete School PYQ workflow (Board -> Class -> Stream/Subject -> Draft -> Publish -> Student View & Download)', async () => {
    const admin = await issueToken('v2-school-admin@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('v2-school-student@example.com', UserRole.VIEWER);
    const cats = await getCategoryIds(admin.token);

    // 1. Create Board (Bihar Board / BSEB)
    const boardRes = await request(app)
      .post('/api/v1/admin/exam-authorities')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Bihar School Examination Board',
        shortName: 'BSEB',
        type: 'SCHOOL_BOARD',
        educationCategoryId: cats.SCHOOL,
        state: 'Bihar',
      });
    expectOk(boardRes, 201);
    const boardId = boardRes.body.data.id as string;

    // 2. Create Class 10 & Class 12
    const c10Res = await request(app)
      .post('/api/v1/admin/academic-levels')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Class 10',
        levelType: 'CLASS',
        educationCategoryId: cats.SCHOOL,
        authorityId: boardId,
        sortOrder: 10,
      });
    expectOk(c10Res, 201);
    const class10Id = c10Res.body.data.id as string;

    const c12Res = await request(app)
      .post('/api/v1/admin/academic-levels')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Class 12',
        levelType: 'CLASS',
        educationCategoryId: cats.SCHOOL,
        authorityId: boardId,
        sortOrder: 12,
      });
    expectOk(c12Res, 201);
    const class12Id = c12Res.body.data.id as string;

    // 3. Create Subjects (Class 10 Maths without stream; Class 12 Physics with Science stream)
    const mathRes = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Mathematics',
        code: 'MATH-10',
        educationCategoryId: cats.SCHOOL,
        authorityId: boardId,
        academicLevelId: class10Id,
      });
    expectOk(mathRes, 201);
    const mathId = mathRes.body.data.id as string;

    const phyRes = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Physics',
        code: 'PHY-12',
        educationCategoryId: cats.SCHOOL,
        authorityId: boardId,
        academicLevelId: class12Id,
        stream: 'Science',
      });
    expectOk(phyRes, 201);
    const phyId = phyRes.body.data.id as string;

    // 4. Reject mismatched subject (Class 12 Physics attached to Class 10 paper)
    const mismatchRes = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'Mismatched Paper')
      .field('educationCategoryId', cats.SCHOOL)
      .field('authorityId', boardId)
      .field('academicLevelId', class10Id)
      .field('subjectId', phyId)
      .field('paperYear', '2025')
      .attach('file', VALID_PDF_BUFFER, { filename: 'bad.pdf', contentType: 'application/pdf' });
    expectFail(mismatchRes, 400);

    // 5. Upload School PYQ as DRAFT
    const uploadRes = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'Bihar Board Class 10 Mathematics 2025')
      .field('educationCategoryId', cats.SCHOOL)
      .field('authorityId', boardId)
      .field('academicLevelId', class10Id)
      .field('subjectId', mathId)
      .field('paperYear', '2025')
      .field('examType', 'Annual')
      .field('status', 'DRAFT')
      .attach('file', VALID_PDF_BUFFER, {
        filename: 'bseb-class10-math-2025.pdf',
        contentType: 'application/pdf',
      });
    expectOk(uploadRes, 201);
    const paperId = uploadRes.body.data.id as string;
    expect(uploadRes.body.data.status).toBe('DRAFT');
    expect(uploadRes.body.data.originalFile.originalFileName).toBe('bseb-class10-math-2025.pdf');

    // 6. Draft paper MUST be hidden from students (list, detail, view, download)
    const hiddenList = await request(app)
      .get(`/api/v1/pyqs?educationCategoryId=${cats.SCHOOL}`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(hiddenList, 200);
    expect(hiddenList.body.data.items).toHaveLength(0);

    const hiddenDetail = await request(app)
      .get(`/api/v1/pyqs/${paperId}`)
      .set('Authorization', `Bearer ${student.token}`);
    expectFail(hiddenDetail, 404);

    const hiddenView = await request(app)
      .get(`/api/v1/pyqs/${paperId}/view`)
      .set('Authorization', `Bearer ${student.token}`);
    expectFail(hiddenView, 404);

    // 7. Admin previews draft PDF
    const adminPreview = await request(app)
      .get(`/api/v1/admin/pyqs/${paperId}/view`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(adminPreview, 200);
    expect(adminPreview.body.data.url).toBeTruthy();

    // 8. Admin publishes paper
    const pubRes = await request(app)
      .patch(`/api/v1/admin/pyqs/${paperId}/publish`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ status: 'PUBLISHED' });
    expectOk(pubRes, 200);
    expect(pubRes.body.data.status).toBe('PUBLISHED');

    // 9. Student discovers filters dynamically & browses published paper
    const filterRes = await request(app)
      .get(`/api/v1/pyqs/filters?educationCategoryId=${cats.SCHOOL}&authorityId=${boardId}`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(filterRes, 200);
    expect(filterRes.body.data.years).toContain(2025);
    expect(filterRes.body.data.academicLevels.some((l: { name: string }) => l.name === 'Class 10')).toBe(true);

    const listRes = await request(app)
      .get(
        `/api/v1/pyqs?educationCategoryId=${cats.SCHOOL}&authorityId=${boardId}&academicLevelId=${class10Id}&subjectId=${mathId}&paperYear=2025`
      )
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(listRes, 200);
    expect(listRes.body.data.items).toHaveLength(1);
    expect(listRes.body.data.items[0].title).toBe('Bihar Board Class 10 Mathematics 2025');
    // Ensure internal fileKey is NOT leaked to student
    expect(listRes.body.data.items[0].originalFile.fileKey).toBeUndefined();

    // 10. Student gets signed view & download URLs and fetches real PDF bytes
    const viewRes = await request(app)
      .get(`/api/v1/pyqs/${paperId}/view`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(viewRes, 200);
    expect(viewRes.body.data.url).toBeTruthy();

    const dlRes = await request(app)
      .get(`/api/v1/pyqs/${paperId}/download`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(dlRes, 200);
    expect(dlRes.body.data.fileName).toBe('bseb-class10-math-2025.pdf');

    // Verify signed local storage URL serves actual PDF bytes
    const signedPath = new URL(viewRes.body.data.url, 'http://localhost').pathname +
      new URL(viewRes.body.data.url, 'http://localhost').search;
    const pdfFetch = await request(app).get(signedPath);
    expect(pdfFetch.status).toBe(200);
    expect(pdfFetch.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfFetch.body).subarray(0, 5).toString('ascii')).toBe('%PDF-');
  });

  it('enforces College university-wide visibility and strict College-specific paper isolation', async () => {
    const admin = await issueToken('v2-college-admin@example.com', UserRole.SUPER_ADMIN);
    const studentA = await issueToken('v2-college-a@example.com', UserRole.VIEWER);
    const studentB = await issueToken('v2-college-b@example.com', UserRole.VIEWER);
    const cats = await getCategoryIds(admin.token);

    // Create University (BRABU)
    const uniRes = await request(app)
      .post('/api/v1/admin/exam-authorities')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Babasaheb Bhimrao Ambedkar Bihar University',
        shortName: 'BRABU',
        type: 'UNIVERSITY',
        educationCategoryId: cats.COLLEGE,
        state: 'Bihar',
      });
    expectOk(uniRes, 201);
    const uniId = uniRes.body.data.id as string;

    // Create two affiliated colleges
    const colARes = await request(app)
      .post('/api/v1/admin/institutions')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'L.S. College Muzaffarpur',
        institutionType: 'COLLEGE',
        affiliatedAuthorityId: uniId,
        city: 'Muzaffarpur',
      });
    expectOk(colARes, 201);
    const collegeAId = colARes.body.data.id as string;

    const colBRes = await request(app)
      .post('/api/v1/admin/institutions')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'RDS College Muzaffarpur',
        institutionType: 'COLLEGE',
        affiliatedAuthorityId: uniId,
        city: 'Muzaffarpur',
      });
    expectOk(colBRes, 201);
    const collegeBId = colBRes.body.data.id as string;

    // Link Student A -> College A, Student B -> College B
    await UserProfile.updateOne(
      { userId: new Types.ObjectId(studentA.userId) },
      { $set: { 'education.institutionId': new Types.ObjectId(collegeAId) } }
    );
    await UserProfile.updateOne(
      { userId: new Types.ObjectId(studentB.userId) },
      { $set: { 'education.institutionId': new Types.ObjectId(collegeBId) } }
    );

    // Create Program (BCA), Session (2024-2027), Level (Semester 1), Subject (Programming in C)
    const progRes = await request(app)
      .post('/api/v1/admin/programs')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Bachelor of Computer Applications',
        shortName: 'BCA',
        programType: 'UG',
        durationYears: 3,
        educationCategoryId: cats.COLLEGE,
        authorityId: uniId,
      });
    expectOk(progRes, 201);
    const programId = progRes.body.data.id as string;

    const sessRes = await request(app)
      .post('/api/v1/admin/academic-sessions')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: '2024-2027',
        startYear: 2024,
        endYear: 2027,
        educationCategoryId: cats.COLLEGE,
        programId,
      });
    expectOk(sessRes, 201);
    const sessionId = sessRes.body.data.id as string;

    const semRes = await request(app)
      .post('/api/v1/admin/academic-levels')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Semester 1',
        levelType: 'SEMESTER',
        educationCategoryId: cats.COLLEGE,
        authorityId: uniId,
        programId,
        sortOrder: 1,
      });
    expectOk(semRes, 201);
    const sem1Id = semRes.body.data.id as string;

    const subRes = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'Programming in C',
        code: 'BCA-101',
        educationCategoryId: cats.COLLEGE,
        authorityId: uniId,
        programId,
        academicLevelId: sem1Id,
      });
    expectOk(subRes, 201);
    const subjectId = subRes.body.data.id as string;

    // Upload 1: University-wide paper (institutionId omitted -> null)
    const uniPaperRes = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'BRABU BCA Sem 1 Programming in C 2024 (University)')
      .field('educationCategoryId', cats.COLLEGE)
      .field('authorityId', uniId)
      .field('programId', programId)
      .field('academicSessionId', sessionId)
      .field('academicLevelId', sem1Id)
      .field('subjectId', subjectId)
      .field('paperYear', '2024')
      .field('status', 'PUBLISHED')
      .attach('file', VALID_PDF_BUFFER, { filename: 'brabu-c-2024.pdf', contentType: 'application/pdf' });
    expectOk(uniPaperRes, 201);
    const uniPaperId = uniPaperRes.body.data.id as string;
    expect(uniPaperRes.body.data.institutionId).toBeNull();

    // Upload 2: College A private internal paper
    const colAPaperRes = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'LS College Internal Programming in C 2024')
      .field('educationCategoryId', cats.COLLEGE)
      .field('authorityId', uniId)
      .field('institutionId', collegeAId)
      .field('programId', programId)
      .field('academicSessionId', sessionId)
      .field('academicLevelId', sem1Id)
      .field('subjectId', subjectId)
      .field('paperYear', '2024')
      .field('examType', 'Internal')
      .field('status', 'PUBLISHED')
      .attach('file', VALID_PDF_BUFFER, { filename: 'lscollege-c-2024.pdf', contentType: 'application/pdf' });
    expectOk(colAPaperRes, 201);
    const colAPaperId = colAPaperRes.body.data.id as string;

    // Student A sees BOTH university-wide paper and College A internal paper
    const listA = await request(app)
      .get(`/api/v1/pyqs?educationCategoryId=${cats.COLLEGE}&authorityId=${uniId}`)
      .set('Authorization', `Bearer ${studentA.token}`);
    expectOk(listA, 200);
    const idsA = (listA.body.data.items as { id: string }[]).map((p) => p.id);
    expect(idsA).toContain(uniPaperId);
    expect(idsA).toContain(colAPaperId);

    // Student B sees university-wide paper, MUST NOT see College A internal paper
    const listB = await request(app)
      .get(`/api/v1/pyqs?educationCategoryId=${cats.COLLEGE}&authorityId=${uniId}`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expectOk(listB, 200);
    const idsB = (listB.body.data.items as { id: string }[]).map((p) => p.id);
    expect(idsB).toContain(uniPaperId);
    expect(idsB).not.toContain(colAPaperId);

    // Student B explicitly filtering by College A's institutionId STILL cannot see College A private paper
    const spoofListB = await request(app)
      .get(`/api/v1/pyqs?educationCategoryId=${cats.COLLEGE}&institutionId=${collegeAId}`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expectOk(spoofListB, 200);
    expect((spoofListB.body.data.items as { id: string }[]).map((p) => p.id)).not.toContain(colAPaperId);

    // Student B CANNOT access College A private paper directly by paper ID (detail, view, download)
    const directDetailB = await request(app)
      .get(`/api/v1/pyqs/${colAPaperId}`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expectFail(directDetailB, 403);

    const directViewB = await request(app)
      .get(`/api/v1/pyqs/${colAPaperId}/view`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expectFail(directViewB, 403);

    const directDownloadB = await request(app)
      .get(`/api/v1/pyqs/${colAPaperId}/download`)
      .set('Authorization', `Bearer ${studentB.token}`);
    expectFail(directDownloadB, 403);

    // Student A CAN view College A private paper
    const viewA = await request(app)
      .get(`/api/v1/pyqs/${colAPaperId}/view`)
      .set('Authorization', `Bearer ${studentA.token}`);
    expectOk(viewA, 200);
  });

  it('supports Competitive exam papers without school/college fields and validates PDF files strictly', async () => {
    const admin = await issueToken('v2-comp-admin@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('v2-comp-student@example.com', UserRole.VIEWER);
    const cats = await getCategoryIds(admin.token);

    const ntaRes = await request(app)
      .post('/api/v1/admin/exam-authorities')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        name: 'National Testing Agency - JEE Main',
        shortName: 'JEE_MAIN',
        type: 'EXAM_CONDUCTING_BODY',
        educationCategoryId: cats.COMPETITIVE,
      });
    expectOk(ntaRes, 201);
    const ntaId = ntaRes.body.data.id as string;

    // Invalid file rejection 1: non-PDF MIME type
    const badMime = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'Invalid MIME')
      .field('educationCategoryId', cats.COMPETITIVE)
      .field('authorityId', ntaId)
      .field('paperYear', '2025')
      .attach('file', Buffer.from('not a pdf'), { filename: 'notes.txt', contentType: 'text/plain' });
    expectFail(badMime, 400);

    // Invalid file rejection 2: spoofed MIME application/pdf with non-PDF bytes
    const fakePdf = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'Spoofed PDF')
      .field('educationCategoryId', cats.COMPETITIVE)
      .field('authorityId', ntaId)
      .field('paperYear', '2025')
      .attach('file', Buffer.from('<html>not really pdf</html>'), {
        filename: 'fake.pdf',
        contentType: 'application/pdf',
      });
    expectFail(fakePdf, 400);

    // Valid Competitive paper (no institution, program, or academicLevel required!)
    const compRes = await request(app)
      .post('/api/v1/admin/pyqs/upload')
      .set('Authorization', `Bearer ${admin.token}`)
      .field('title', 'JEE Main 2025 Jan 24 Shift 1')
      .field('educationCategoryId', cats.COMPETITIVE)
      .field('authorityId', ntaId)
      .field('paperYear', '2025')
      .field('examStage', 'Paper 1')
      .field('examSession', 'Session 1')
      .field('shift', 'Shift 1')
      .field('paperCode', 'JM25-S1-D1')
      .field('status', 'PUBLISHED')
      .attach('file', VALID_PDF_BUFFER, { filename: 'jee-2025-s1.pdf', contentType: 'application/pdf' });
    expectOk(compRes, 201);
    const compPaperId = compRes.body.data.id as string;

    // Student filters competitive papers by shift & session
    const browse = await request(app)
      .get(`/api/v1/pyqs?educationCategoryId=${cats.COMPETITIVE}&authorityId=${ntaId}&shift=Shift%201`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(browse, 200);
    expect(browse.body.data.items).toHaveLength(1);
    expect(browse.body.data.items[0].paperCode).toBe('JM25-S1-D1');

    // Archiving hides paper from student
    const archiveRes = await request(app)
      .patch(`/api/v1/admin/pyqs/${compPaperId}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(archiveRes, 200);
    expect(archiveRes.body.data.status).toBe('ARCHIVED');

    const afterArchive = await request(app)
      .get(`/api/v1/pyqs/${compPaperId}`)
      .set('Authorization', `Bearer ${student.token}`);
    expectFail(afterArchive, 404);
  });

  it('migrates legacy v1 PYQ records safely and idempotently without losing data', async () => {
    const adminId = new Types.ObjectId();
    // Seed legacy v1 records directly
    const legacyExam = await Exam.create({
      name: 'Legacy CBSE Board',
      code: 'LEGACY_CBSE',
      slug: 'legacy-cbse',
      category: 'SCHOOL',
      status: 'ACTIVE',
      createdBy: adminId,
    });
    const legacyLevel = await AcademicLevel.create({
      examId: legacyExam._id,
      name: 'Class 10 Legacy',
      code: 'C10_LEGACY',
      levelType: 'CLASS',
      status: 'ACTIVE',
      createdBy: adminId,
    });
    const legacySubject = await PyqSubject.create({
      examId: legacyExam._id,
      name: 'Science Legacy',
      code: 'SCI_LEGACY',
      slug: 'science-legacy',
      status: 'ACTIVE',
      createdBy: adminId,
    });
    const legacyPaper = await QuestionPaper.create({
      examId: legacyExam._id,
      academicLevelId: legacyLevel._id,
      subjectId: legacySubject._id,
      title: 'Legacy CBSE 2023 Science Paper',
      year: 2023,
      paperYear: 2023,
      status: 'DRAFT',
      createdBy: adminId,
    });

    // Run migration first time
    const run1 = await migratePyqToV2();
    expect(run1.examsMigrated).toBeGreaterThanOrEqual(1);
    expect(run1.papersMigrated).toBeGreaterThanOrEqual(1);
    expect(run1.papersFlaggedForReview).toBeGreaterThanOrEqual(1);

    // Verify migrated paper has category + authority and is flagged for admin review (no PDF yet)
    const schoolCat = await EducationCategory.findOne({ name: 'SCHOOL' }).lean();
    const mappedAuth = await ExamAuthority.findOne({ legacyExamId: legacyExam._id }).lean();
    const migratedPaper = await QuestionPaper.findById(legacyPaper._id).lean();
    expect(schoolCat).toBeTruthy();
    expect(mappedAuth).toBeTruthy();
    expect(String(migratedPaper?.educationCategoryId)).toBe(String(schoolCat?._id));
    expect(String(migratedPaper?.authorityId)).toBe(String(mappedAuth?._id));
    expect(migratedPaper?.needsAdminReview).toBe(true);
    expect(migratedPaper?.paperYear).toBe(2023);

    // Run migration second time — must be idempotent (0 newly migrated)
    const run2 = await migratePyqToV2();
    expect(run2.examsMigrated).toBe(0);
    expect(run2.papersMigrated).toBe(0);
  });
});
