import http from 'node:http';
import request from 'supertest';
import { io as ioClient, type Socket } from 'socket.io-client';
import { afterAll, describe, expect, it } from 'vitest';
import { UserRole } from '../shared/constants';
import {
  AnswerReviewPolicy,
  ExplanationVisibility,
  QuizAttemptStatus,
  QuizSetStatus,
  ResultVisibility,
} from '../../constants/quiz.constants';
import { closeSocketServer, initSocketServer } from '../../infrastructure/realtime/socket';
import { QuizAnswer, QuizAttempt, QuizQuestion, QuizResult, QuizSet } from './models';
import {
  processQuizSetDeadline,
  reconcileExpiredQuizAttempts,
} from './workers/quiz-deadline.processor';
import {
  recordQuestionClosed,
  recordQuestionOpened,
  recordQuizHeartbeat,
} from './services/quiz-time-tracking.service';
import { finalizeQuizAttempt } from './services/quiz-scoring.service';
import { buildApp, createUserDirect, expectFail, expectOk, login } from '../../test/helpers';

// Minimal valid 1x1 PNG buffer (exact PNG magic header + IHDR/IDAT/IEND)
const VALID_PNG_BUFFER = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex'
);

const FAKE_IMAGE_BUFFER = Buffer.from('NOT-AN-IMAGE-PLAIN-TEXT', 'utf-8');

describe('Shikvya Phase 1 – Sets & Quiz Module (Complete Integration Suite)', () => {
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


  async function joinQuiz(token: string, setId: string) {
    const res = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/join`)
      .set('Authorization', `Bearer ${token}`);
    expect([200, 201]).toContain(res.status);
    expect(res.body.success).toBe(true);
    return res;
  }

  async function seedAcademicHierarchy(adminToken: string, suffix: string) {
    const catRes = await request(app)
      .get('/api/v1/admin/education-categories?limit=20')
      .set('Authorization', `Bearer ${adminToken}`);
    expectOk(catRes, 200);
    const school = (catRes.body.data.items as { id: string; name: string }[]).find(
      (c) => c.name === 'SCHOOL'
    );
    expect(school).toBeDefined();

    const authRes = await request(app)
      .post('/api/v1/admin/exam-authorities')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `CBSE ${suffix}`,
        shortName: `CBSE-${suffix}`,
        type: 'SCHOOL_BOARD',
        educationCategoryId: school!.id,
      });
    expectOk(authRes, 201);

    const levelRes = await request(app)
      .post('/api/v1/admin/academic-levels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Class 10 ${suffix}`,
        levelType: 'CLASS',
        educationCategoryId: school!.id,
        authorityId: authRes.body.data.id,
      });
    expectOk(levelRes, 201);

    const subjRes = await request(app)
      .post('/api/v1/admin/subjects')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: `Science ${suffix}`,
        code: `SCI-${suffix}`,
        educationCategoryId: school!.id,
        authorityId: authRes.body.data.id,
        academicLevelId: levelRes.body.data.id,
      });
    expectOk(subjRes, 201);

    return {
      educationCategoryId: school!.id,
      authorityId: authRes.body.data.id as string,
      academicLevelId: levelRes.body.data.id as string,
      subjectId: subjRes.body.data.id as string,
    };
  }

  async function createSetWithQuestions(
    adminToken: string,
    academic: {
      educationCategoryId: string;
      authorityId: string;
      academicLevelId: string;
      subjectId: string;
    },
    overrides: Record<string, unknown> = {},
    questionCount = 3
  ) {
    const now = Date.now();
    const startAt = new Date(now - 5 * 60_000).toISOString();
    const endAt = new Date(now + 55 * 60_000).toISOString();

    const setRes = await request(app)
      .post('/api/v1/admin/quiz-sets')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Physics Mock Set',
        description: 'Phase 1 test set',
        educationCategoryId: academic.educationCategoryId,
        authorityId: academic.authorityId,
        academicLevelId: academic.academicLevelId,
        subjectId: academic.subjectId,
        positiveMarks: 4,
        negativeMarkingEnabled: true,
        negativeMarks: 1,
        passingMarks: 4,
        maxAttempts: 2,
        startAt,
        endAt,
        timezone: 'Asia/Kolkata',
        resultVisibility: ResultVisibility.IMMEDIATE,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_SUBMIT,
        explanationVisibility: ExplanationVisibility.AFTER_SUBMIT,
        ...overrides,
      });
    expectOk(setRes, 201);
    const setId = setRes.body.data.id as string;

    const questions: {
      id: string;
      correctOptionId: string;
      wrongOptionId: string;
    }[] = [];

    for (let i = 1; i <= questionCount; i += 1) {
      const qRes = await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/questions`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          questionText: {
            en: `Question ${i} in English?`,
            hi: `प्रश्न ${i} हिंदी में?`,
          },
          explanation: {
            en: `Explanation ${i} EN`,
            hi: `व्याख्या ${i} HI`,
          },
          marks: 4,
          negativeMarks: 1,
          options: [
            { optionId: `q${i}-opt-a`, text: { en: 'Option A', hi: 'विकल्प अ' }, order: 1 },
            { optionId: `q${i}-opt-b`, text: { en: 'Option B', hi: 'विकल्प ब' }, order: 2 },
            { optionId: `q${i}-opt-c`, text: { en: 'Option C', hi: 'विकल्प स' }, order: 3 },
            { optionId: `q${i}-opt-d`, text: { en: 'Option D', hi: 'विकल्प द' }, order: 4 },
          ],
          correctOptionId: `q${i}-opt-b`,
        });
      expectOk(qRes, 201);
      questions.push({
        id: qRes.body.data.id as string,
        correctOptionId: `q${i}-opt-b`,
        wrongOptionId: `q${i}-opt-a`,
      });
    }

    return { setId, questions, set: setRes.body.data };
  }

  afterAll(async () => {
    await closeSocketServer();
  });

  // ─── 1. Admin RBAC, CRUD, Bilingual Questions, Image Uploads & Schedule Validation ───

  it('enforces admin RBAC, bilingual question management, image uploads, and delete/archive protection', async () => {
    const admin = await issueToken('quiz-admin-1@example.com', UserRole.SUPER_ADMIN);
    const support = await issueToken('quiz-support-1@example.com', UserRole.SUPPORT_ADMIN);
    const student = await issueToken('quiz-student-1@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A1');

    // Student blocked from admin quiz routes
    const studentCreate = await request(app)
      .post('/api/v1/admin/quiz-sets')
      .set('Authorization', `Bearer ${student.token}`)
      .send({ title: 'Blocked' });
    expectFail(studentCreate, 403);

    // SUPPORT_ADMIN has QUIZ_READ but not QUIZ_WRITE
    const supportList = await request(app)
      .get('/api/v1/admin/quiz-sets')
      .set('Authorization', `Bearer ${support.token}`);
    expectOk(supportList, 200);

    const supportCreate = await request(app)
      .post('/api/v1/admin/quiz-sets')
      .set('Authorization', `Bearer ${support.token}`)
      .send({
        title: 'Blocked',
        educationCategoryId: academic.educationCategoryId,
        subjectId: academic.subjectId,
        startAt: new Date(Date.now() + 60_000).toISOString(),
        endAt: new Date(Date.now() + 3600_000).toISOString(),
      });
    expectFail(supportCreate, 403);

    // Invalid schedule (endAt <= startAt) rejected
    const badSchedule = await request(app)
      .post('/api/v1/admin/quiz-sets')
      .set('Authorization', `Bearer ${admin.token}`)
      .send({
        title: 'Bad Schedule',
        educationCategoryId: academic.educationCategoryId,
        subjectId: academic.subjectId,
        startAt: new Date(Date.now() + 3600_000).toISOString(),
        endAt: new Date(Date.now() + 1800_000).toISOString(),
      });
    expectFail(badSchedule, 400);

    // Create set with bilingual questions
    const { setId, questions } = await createSetWithQuestions(admin.token, academic, {}, 2);
    const q1 = questions[0];

    // Upload valid PNG for question image
    const qImgRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/questions/${q1.id}/image`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', VALID_PNG_BUFFER, { filename: 'diagram.png', contentType: 'image/png' });
    expectOk(qImgRes, 200);
    expect(qImgRes.body.data.questionImage.url).toBeTruthy();
    expect(qImgRes.body.data.questionImage.mimeType).toBe('image/png');

    // Reject spoofed MIME / invalid file signature
    const badImgRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/questions/${q1.id}/image`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', FAKE_IMAGE_BUFFER, { filename: 'fake.png', contentType: 'image/png' });
    expectFail(badImgRes, 400);

    // Upload valid PNG for option image
    const optImgRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/questions/${q1.id}/options/${q1.correctOptionId}/image`)
      .set('Authorization', `Bearer ${admin.token}`)
      .attach('file', VALID_PNG_BUFFER, { filename: 'opt.png', contentType: 'image/png' });
    expectOk(optImgRes, 200);
    const updatedOpt = optImgRes.body.data.options.find(
      (o: { optionId: string }) => o.optionId === q1.correctOptionId
    );
    expect(updatedOpt.image.url).toBeTruthy();

    // Duplicate & reorder questions
    const dupRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/questions/${q1.id}/duplicate`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(dupRes, 201);
    expect(dupRes.body.data.id).not.toBe(q1.id);

    // Preview returns bilingual content
    const previewRes = await request(app)
      .get(`/api/v1/admin/quiz-sets/${setId}/preview`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(previewRes, 200);
    expect(previewRes.body.data.questions.length).toBe(3);

    // Publish, unpublish, publish again
    const pubRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(pubRes, 200);
    expect(pubRes.body.data.status).toBe(QuizSetStatus.PUBLISHED);

    // Student starts attempt -> permanent delete must now be blocked
    await joinQuiz(student.token, setId);
    const startRes = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ language: 'hi' });
    expectOk(startRes, 201);

    // Editing schedule while active attempts exist is blocked unless forceReschedule=true
    const blockReschedule = await request(app)
      .patch(`/api/v1/admin/quiz-sets/${setId}`)
      .set('Authorization', `Bearer ${admin.token}`)
      .send({ endAt: new Date(Date.now() + 90 * 60_000).toISOString() });
    expectFail(blockReschedule, 409);

    // Deleting a set with attempts is blocked -> must archive instead
    const blockDelete = await request(app)
      .delete(`/api/v1/admin/quiz-sets/${setId}`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectFail(blockDelete, 409);

    const archiveRes = await request(app)
      .post(`/api/v1/admin/quiz-sets/${setId}/archive`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(archiveRes, 200);
    expect(archiveRes.body.data.status).toBe(QuizSetStatus.ARCHIVED);
  });

  // ─── 2. Fixed Deadline & Availability Window Enforcement ───────────────────

  it('enforces availability window and identical fixed deadline for students starting at different times', async () => {
    const admin = await issueToken('quiz-admin-2@example.com', UserRole.SUPER_ADMIN);
    const studentA = await issueToken('quiz-student-2a@example.com', UserRole.VIEWER);
    const studentB = await issueToken('quiz-student-2b@example.com', UserRole.VIEWER);
    const studentC = await issueToken('quiz-student-2c@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A2');

    // A) Upcoming set (starts in 30 mins) -> student cannot start before startAt
    const upcoming = await createSetWithQuestions(
      admin.token,
      academic,
      {
        title: 'Upcoming Set',
        startAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        endAt: new Date(Date.now() + 90 * 60_000).toISOString(),
      },
      1
    );
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${upcoming.setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(studentA.token, upcoming.setId);
    const earlyStart = await request(app)
      .post(`/api/v1/student/quiz-sets/${upcoming.setId}/start`)
      .set('Authorization', `Bearer ${studentA.token}`)
      .send({ language: 'en' });
    expectFail(earlyStart, 403);

    // B) Live set: fixed window [now - 10m, now + 50m]
    const fixedStart = new Date(Date.now() - 10 * 60_000);
    const fixedEnd = new Date(Date.now() + 50 * 60_000);
    const live = await createSetWithQuestions(
      admin.token,
      academic,
      {
        title: 'Live Fixed Deadline Set',
        startAt: fixedStart.toISOString(),
        endAt: fixedEnd.toISOString(),
      },
      2
    );
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${live.setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(studentA.token, live.setId);
    const startA = await request(app)
      .post(`/api/v1/student/quiz-sets/${live.setId}/start`)
      .set('Authorization', `Bearer ${studentA.token}`)
      .send({ language: 'en' });
    expectOk(startA, 201);

    await joinQuiz(studentB.token, live.setId);
    const startB = await request(app)
      .post(`/api/v1/student/quiz-sets/${live.setId}/start`)
      .set('Authorization', `Bearer ${studentB.token}`)
      .send({ language: 'hi' });
    expectOk(startB, 201);

    // Both students get the EXACT SAME fixed deadline = set.endAt
    expect(new Date(startA.body.data.attempt.deadlineAt).getTime()).toBe(fixedEnd.getTime());
    expect(new Date(startB.body.data.attempt.deadlineAt).getTime()).toBe(fixedEnd.getTime());

    // Simulate deadline passing: move set.endAt and attempts.deadlineAt to the past
    const pastEnd = new Date(Date.now() - 5_000);
    await QuizSet.updateOne({ _id: live.setId }, { $set: { endAt: pastEnd } });
    await QuizAttempt.updateMany({ quizSetId: live.setId }, { $set: { deadlineAt: pastEnd } });

    // Student C cannot start after endAt
    await joinQuiz(studentC.token, live.setId);
    const lateStart = await request(app)
      .post(`/api/v1/student/quiz-sets/${live.setId}/start`)
      .set('Authorization', `Bearer ${studentC.token}`)
      .send({ language: 'en' });
    expectFail(lateStart, 403);

    // Student A cannot save answers after deadline (API auto-submits expired attempt & rejects with 409)
    const lateAnswer = await request(app)
      .put(
        `/api/v1/student/quiz-attempts/${startA.body.data.attempt.id}/answers/${live.questions[0].id}`
      )
      .set('Authorization', `Bearer ${studentA.token}`)
      .send({ selectedOptionId: live.questions[0].correctOptionId });
    expectFail(lateAnswer, 409);

    // BullMQ deadline processor auto-submits all remaining active attempts for the set (Student B)
    const processed = await processQuizSetDeadline(live.setId);
    expect(processed.processed).toBe(1);

    const attemptsAfter = await QuizAttempt.find({ quizSetId: live.setId }).lean();
    expect(attemptsAfter.length).toBe(2);
    expect(attemptsAfter.every((a) => a.status === QuizAttemptStatus.AUTO_SUBMITTED)).toBe(true);

    // Running reconciliation again is idempotent (0 remaining)
    const reconciled = await reconcileExpiredQuizAttempts();
    expect(reconciled.processed).toBe(0);
  });

  // ─── 3. Attempt Integrity, Ownership, Max Attempts, Reconnect & Idempotent Submit ───

  it('prevents duplicate active attempts, enforces ownership & maxAttempts, restores saved answers, and submits idempotently', async () => {
    const admin = await issueToken('quiz-admin-3@example.com', UserRole.SUPER_ADMIN);
    const student1 = await issueToken('quiz-student-3a@example.com', UserRole.VIEWER);
    const student2 = await issueToken('quiz-student-3b@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A3');

    const { setId, questions } = await createSetWithQuestions(
      admin.token,
      academic,
      { maxAttempts: 1 },
      3
    );
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(student1.token, setId);
    const start1 = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student1.token}`)
      .send({ language: 'en' });
    expectOk(start1, 201);
    const attemptId = start1.body.data.attempt.id as string;

    // Never expose correctOptionId or explanation in start payload
    for (const q of start1.body.data.questions) {
      expect(q.correctOptionId).toBeUndefined();
      expect(q.explanation).toBeUndefined();
    }

    // Duplicate active attempt rejected (409)
    await joinQuiz(student1.token, setId);
    const dupStart = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student1.token}`)
      .send({ language: 'en' });
    expectFail(dupStart, 409);

    // Other student cannot read or modify student1's attempt (403)
    const hijackGet = await request(app)
      .get(`/api/v1/student/quiz-attempts/${attemptId}`)
      .set('Authorization', `Bearer ${student2.token}`);
    expectFail(hijackGet, 403);

    const hijackPut = await request(app)
      .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[0].id}`)
      .set('Authorization', `Bearer ${student2.token}`)
      .send({ selectedOptionId: questions[0].correctOptionId });
    expectFail(hijackPut, 403);

    // Save answer -> change answer -> mark for review
    expectOk(
      await request(app)
        .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[0].id}`)
        .set('Authorization', `Bearer ${student1.token}`)
        .send({ selectedOptionId: questions[0].wrongOptionId }),
      200
    );
    expectOk(
      await request(app)
        .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[0].id}`)
        .set('Authorization', `Bearer ${student1.token}`)
        .send({ selectedOptionId: questions[0].correctOptionId, isMarkedForReview: true }),
      200
    );
    expectOk(
      await request(app)
        .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[1].id}`)
        .set('Authorization', `Bearer ${student1.token}`)
        .send({ selectedOptionId: questions[1].wrongOptionId }),
      200
    );

    // Reconnect / resume restores saved answers and review flags
    const resumed = await request(app)
      .get(`/api/v1/student/quiz-attempts/${attemptId}?language=hi`)
      .set('Authorization', `Bearer ${student1.token}`);
    expectOk(resumed, 200);
    const ans0 = resumed.body.data.answers.find(
      (a: { questionId: string }) => a.questionId === questions[0].id
    );
    expect(ans0.selectedOptionId).toBe(questions[0].correctOptionId);
    expect(ans0.isMarkedForReview).toBe(true);

    // Concurrent manual submit + auto-submit are idempotent (only 1 QuizResult)
    const [manualSub, autoSub] = await Promise.all([
      request(app)
        .post(`/api/v1/student/quiz-attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${student1.token}`),
      finalizeQuizAttempt({ attemptId, finalStatus: QuizAttemptStatus.AUTO_SUBMITTED }),
    ]);
    expectOk(manualSub, 200);
    expect(autoSub).toBeTruthy();

    const resultDocs = await QuizResult.find({ attemptId }).lean();
    expect(resultDocs.length).toBe(1);
    // Q1 correct (+4), Q2 wrong (-1), Q3 skipped (0) => 3 marks out of 12, accuracy 50%
    expect(resultDocs[0].obtainedMarks).toBe(3);
    expect(resultDocs[0].correctCount).toBe(1);
    expect(resultDocs[0].incorrectCount).toBe(1);
    expect(resultDocs[0].skippedCount).toBe(1);
    expect(resultDocs[0].accuracy).toBe(50);

    // Max attempts enforced (maxAttempts = 1)
    await joinQuiz(student1.token, setId);
    const secondAttempt = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student1.token}`)
      .send({ language: 'en' });
    expectFail(secondAttempt, 403);
  });

  // ─── 4. Result Visibility & Answer-Review Policy Enforcement ───────────────

  it('enforces resultVisibility and answerReviewPolicy so correct answers never leak early', async () => {
    const admin = await issueToken('quiz-admin-4@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('quiz-student-4@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A4');

    const { setId, questions } = await createSetWithQuestions(
      admin.token,
      academic,
      {
        resultVisibility: ResultVisibility.AFTER_END_TIME,
        answerReviewPolicy: AnswerReviewPolicy.AFTER_END_TIME,
        explanationVisibility: ExplanationVisibility.AFTER_END_TIME,
      },
      2
    );
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(student.token, setId);
    const startRes = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ language: 'en' });
    const attemptId = startRes.body.data.attempt.id as string;

    expectOk(
      await request(app)
        .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[0].id}`)
        .set('Authorization', `Bearer ${student.token}`)
        .send({ selectedOptionId: questions[0].correctOptionId }),
      200
    );
    expectOk(
      await request(app)
        .post(`/api/v1/student/quiz-attempts/${attemptId}/submit`)
        .set('Authorization', `Bearer ${student.token}`),
      200
    );

    // Before endAt: result & answer review withheld
    const beforeEnd = await request(app)
      .get(`/api/v1/student/quiz-attempts/${attemptId}/result`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(beforeEnd, 200);
    expect(beforeEnd.body.data.available).toBe(false);
    expect(beforeEnd.body.data.obtainedMarks).toBeUndefined();
    expect(beforeEnd.body.data.review).toBeUndefined();

    // After endAt: result & answer review released
    await QuizSet.updateOne({ _id: setId }, { $set: { endAt: new Date(Date.now() - 1000) } });
    const afterEnd = await request(app)
      .get(`/api/v1/student/quiz-attempts/${attemptId}/result`)
      .set('Authorization', `Bearer ${student.token}`);
    expectOk(afterEnd, 200);
    expect(afterEnd.body.data.available).toBe(true);
    expect(afterEnd.body.data.obtainedMarks).toBe(4);
    expect(afterEnd.body.data.review[0].correctOptionId).toBe(questions[0].correctOptionId);
    expect(afterEnd.body.data.review[0].explanation).toBeTruthy();
  });

  // ─── 5. Question Time Tracking (Multi-visit, Dedup, No Overlap) ────────────

  it('tracks multi-visit question time accurately, deduplicates events, and prevents overlapping sessions', async () => {
    const admin = await issueToken('quiz-admin-5@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('quiz-student-5@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A5');

    const { setId, questions } = await createSetWithQuestions(admin.token, academic, {}, 2);
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(student.token, setId);
    const startRes = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ language: 'en' });
    const attemptId = startRes.body.data.attempt.id as string;

    const t0 = Date.now();
    // Visit 1 on Q1: 12 seconds
    await recordQuestionOpened({
      attemptId,
      studentId: student.userId,
      questionId: questions[0].id,
      eventId: 'evt-1',
      now: new Date(t0),
    });
    // Duplicate open event must be ignored
    const dupOpen = await recordQuestionOpened({
      attemptId,
      studentId: student.userId,
      questionId: questions[0].id,
      eventId: 'evt-1',
      now: new Date(t0 + 2000),
    });
    expect(dupOpen.deduplicated).toBe(true);

    // Heartbeat at +6s
    await recordQuizHeartbeat({
      attemptId,
      studentId: student.userId,
      questionId: questions[0].id,
      now: new Date(t0 + 6_000),
    });

    // Opening Q2 at +12s automatically closes Q1 (no overlapping sessions!)
    await recordQuestionOpened({
      attemptId,
      studentId: student.userId,
      questionId: questions[1].id,
      eventId: 'evt-2',
      now: new Date(t0 + 12_000),
    });

    // Close Q2 at +20s (8 seconds on Q2)
    await recordQuestionClosed({
      attemptId,
      studentId: student.userId,
      questionId: questions[1].id,
      eventId: 'evt-3',
      now: new Date(t0 + 20_000),
    });

    // Visit 2 on Q1: +22s to +30s (8 seconds more -> total 20s on Q1)
    await recordQuestionOpened({
      attemptId,
      studentId: student.userId,
      questionId: questions[0].id,
      eventId: 'evt-4',
      now: new Date(t0 + 22_000),
    });
    await recordQuestionClosed({
      attemptId,
      studentId: student.userId,
      questionId: questions[0].id,
      eventId: 'evt-5',
      now: new Date(t0 + 30_000),
    });

    const ans1 = await QuizAnswer.findOne({ attemptId, questionId: questions[0].id }).lean();
    const ans2 = await QuizAnswer.findOne({ attemptId, questionId: questions[1].id }).lean();

    expect(ans1?.viewSessions.length).toBe(2);
    expect(ans1?.totalTimeSpentMs).toBe(20_000);
    expect(ans2?.viewSessions.length).toBe(1);
    expect(ans2?.totalTimeSpentMs).toBe(8_000);
  });

  // ─── 6. Leaderboard Tie-Breaking, Best-Attempt Policy & Admin Analytics ────

  it('computes leaderboard with score -> accuracy -> time tie-breaks, best-attempt policy, and admin analytics', async () => {
    const admin = await issueToken('quiz-admin-6@example.com', UserRole.SUPER_ADMIN);
    const s1 = await issueToken('quiz-lb-1@example.com', UserRole.VIEWER);
    const s2 = await issueToken('quiz-lb-2@example.com', UserRole.VIEWER);
    const s3 = await issueToken('quiz-lb-3@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A6');

    const { setId, questions } = await createSetWithQuestions(
      admin.token,
      academic,
      { maxAttempts: 2 },
      3
    );
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    async function completeAttempt(
      studentToken: string,
      answers: (string | null)[],
      timeSpentMs: number
    ) {
      await joinQuiz(studentToken, setId);
      const start = await request(app)
        .post(`/api/v1/student/quiz-sets/${setId}/start`)
        .set('Authorization', `Bearer ${studentToken}`)
        .send({ language: 'en' });
      expectOk(start, 201);
      const attemptId = start.body.data.attempt.id as string;

      for (let i = 0; i < answers.length; i += 1) {
        if (answers[i]) {
          expectOk(
            await request(app)
              .put(`/api/v1/student/quiz-attempts/${attemptId}/answers/${questions[i].id}`)
              .set('Authorization', `Bearer ${studentToken}`)
              .send({ selectedOptionId: answers[i] }),
            200
          );
        }
      }

      expectOk(
        await request(app)
          .post(`/api/v1/student/quiz-attempts/${attemptId}/submit`)
          .set('Authorization', `Bearer ${studentToken}`),
        200
      );

      // Set deterministic completion time for tie-breaker verification
      await QuizResult.updateOne({ attemptId }, { $set: { totalTimeSpentMs: timeSpentMs } });
      await QuizAttempt.updateOne({ _id: attemptId }, { $set: { totalTimeSpentMs: timeSpentMs } });
      return attemptId;
    }

    // s1 Attempt 1: 1 correct (+4), 0 wrong -> score 4, accuracy 100%, time 30s
    await completeAttempt(s1.token, [questions[0].correctOptionId, null, null], 30_000);
    // s1 Attempt 2 (better score): 2 correct (+8), 0 wrong -> score 8, accuracy 100%, time 40s
    await completeAttempt(
      s1.token,
      [questions[0].correctOptionId, questions[1].correctOptionId, null],
      40_000
    );

    // s2: 2 correct (+8), 0 wrong -> score 8, accuracy 100%, time 20s (faster than s1 -> Rank 1!)
    await completeAttempt(
      s2.token,
      [questions[0].correctOptionId, questions[1].correctOptionId, null],
      20_000
    );

    // s3: 2 correct (+8), 1 wrong (-1) -> score 7, accuracy 66.67%, time 15s (Rank 3)
    await completeAttempt(
      s3.token,
      [questions[0].correctOptionId, questions[1].correctOptionId, questions[2].wrongOptionId],
      15_000
    );

    const lbRes = await request(app)
      .get(`/api/v1/student/quiz-sets/${setId}/leaderboard`)
      .set('Authorization', `Bearer ${s1.token}`);
    expectOk(lbRes, 200);
    const items = lbRes.body.data.items as {
      rank: number;
      studentId: string;
      obtainedMarks: number;
    }[];
    // Best-attempt policy: only 3 unique students (not 4 attempts)
    expect(items.length).toBe(3);
    expect(items[0].studentId).toBe(s2.userId);
    expect(items[0].rank).toBe(1);
    expect(items[1].studentId).toBe(s1.userId);
    expect(items[1].rank).toBe(2);
    expect(items[2].studentId).toBe(s3.userId);
    expect(items[2].rank).toBe(3);

    // Scoped subject leaderboard works
    const subjLb = await request(app)
      .get(`/api/v1/student/quiz-leaderboard?scope=subject&scopeId=${academic.subjectId}`)
      .set('Authorization', `Bearer ${s1.token}`);
    expectOk(subjLb, 200);
    expect(subjLb.body.data.items.length).toBeGreaterThanOrEqual(3);

    // Admin analytics & attempts listing
    const analyticsRes = await request(app)
      .get(`/api/v1/admin/quiz-sets/${setId}/analytics`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(analyticsRes, 200);
    expect(analyticsRes.body.data.summary.totalStartedAttempts).toBe(4);
    expect(analyticsRes.body.data.summary.completedAttempts).toBe(4);
    expect(analyticsRes.body.data.summary.highestScore).toBe(8);
    expect(analyticsRes.body.data.questionAnalytics.length).toBe(3);

    const attemptsRes = await request(app)
      .get(`/api/v1/admin/quiz-sets/${setId}/attempts`)
      .set('Authorization', `Bearer ${admin.token}`);
    expectOk(attemptsRes, 200);
    expect(attemptsRes.body.data.items.length).toBe(4);
  });

  // ─── 7. Socket.IO Real-time Quiz Flow ────────────────────────────────────

  it('authenticates Socket.IO, joins attempt, tracks question time, saves answers, and submits via socket', async () => {
    const admin = await issueToken('quiz-admin-7@example.com', UserRole.SUPER_ADMIN);
    const student = await issueToken('quiz-student-7@example.com', UserRole.VIEWER);
    const academic = await seedAcademicHierarchy(admin.token, 'A7');

    const { setId, questions } = await createSetWithQuestions(admin.token, academic, {}, 2);
    expectOk(
      await request(app)
        .post(`/api/v1/admin/quiz-sets/${setId}/publish`)
        .set('Authorization', `Bearer ${admin.token}`),
      200
    );

    await joinQuiz(student.token, setId);
    const startRes = await request(app)
      .post(`/api/v1/student/quiz-sets/${setId}/start`)
      .set('Authorization', `Bearer ${student.token}`)
      .send({ language: 'en' });
    const attemptId = startRes.body.data.attempt.id as string;

    const server = http.createServer(app);
    initSocketServer(server);
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const port = (server.address() as { port: number }).port;

    let socket: Socket | null = null;
    try {
      // Unauthenticated socket rejected
      await expect(
        new Promise<void>((resolve, reject) => {
          const bad = ioClient(`http://127.0.0.1:${port}`, {
            transports: ['websocket'],
            reconnection: false,
          });
          bad.on('connect', () => {
            bad.disconnect();
            resolve();
          });
          bad.on('connect_error', (err) => {
            bad.disconnect();
            reject(err);
          });
        })
      ).rejects.toBeTruthy();

      // Authenticated socket connects
      socket = ioClient(`http://127.0.0.1:${port}`, {
        transports: ['websocket'],
        reconnection: false,
        auth: { token: student.token },
      });
      await new Promise<void>((resolve, reject) => {
        socket!.on('connect', resolve);
        socket!.on('connect_error', reject);
      });

      const emitAck = <T = Record<string, unknown>>(event: string, payload: unknown) =>
        new Promise<T>((resolve) => {
          socket!.emit(event, payload, (resp: T) => resolve(resp));
        });

      const joinResp = await emitAck<{ ok: boolean; data: { attemptId: string } }>('quiz:join', {
        attemptId,
      });
      expect(joinResp.ok).toBe(true);
      expect(joinResp.data.attemptId).toBe(attemptId);

      const openResp = await emitAck<{ ok: boolean }>('question:opened', {
        attemptId,
        questionId: questions[0].id,
        eventId: 'sock-open-1',
      });
      expect(openResp.ok).toBe(true);

      const ansResp = await emitAck<{ ok: boolean }>('answer:updated', {
        attemptId,
        questionId: questions[0].id,
        selectedOptionId: questions[0].correctOptionId,
      });
      expect(ansResp.ok).toBe(true);

      const hbResp = await emitAck<{ ok: boolean }>('quiz:heartbeat', {
        attemptId,
        questionId: questions[0].id,
      });
      expect(hbResp.ok).toBe(true);

      // Disconnect does NOT auto-submit the attempt
      socket.disconnect();
      const stillActive = await QuizAttempt.findById(attemptId).lean();
      expect(stillActive?.status).toBe(QuizAttemptStatus.IN_PROGRESS);

      // Reconnect & submit via socket
      socket.connect();
      await new Promise<void>((resolve, reject) => {
        socket!.on('connect', resolve);
        socket!.on('connect_error', reject);
      });
      await emitAck('quiz:join', { attemptId });

      const submitResp = await emitAck<{ ok: boolean; data: { status: string; attemptId: string } }>(
        'quiz:submit',
        { attemptId }
      );
      expect(submitResp.ok).toBe(true);
      expect(submitResp.data.status).toBe(QuizAttemptStatus.SUBMITTED);

      const resultRes = await request(app)
        .get(`/api/v1/student/quiz-attempts/${attemptId}/result`)
        .set('Authorization', `Bearer ${student.token}`);
      expectOk(resultRes, 200);
      expect(resultRes.body.data.obtainedMarks).toBe(4);
    } finally {
      socket?.disconnect();
      await closeSocketServer();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
