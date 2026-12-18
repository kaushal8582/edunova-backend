import { Router } from 'express';
import { authenticate } from '../../../middleware/authenticate';
import { authorize } from '../../../middleware/authorize';
import { validateRequest } from '../../../middleware/validateRequest';
import { Permission } from '../../../constants/permissions';
import * as ctrl from '../controllers/admin-academic.controller';
import * as v2Ctrl from '../controllers/admin-academic-v2.controller';
import {
  academicLevelIdParamsSchema,
  academicStructureQuerySchema,
  chapterIdParamsSchema,
  createChapterSchema,
  createExamSchema,
  createSyllabusSchema,
  createTopicSchema,
  examIdParamsSchema,
  listChaptersQuerySchema,
  listExamsQuerySchema,
  listSyllabiQuerySchema,
  listTopicsQuerySchema,
  subjectIdParamsSchema,
  syllabusIdParamsSchema,
  topicIdParamsSchema,
  updateChapterSchema,
  updateExamSchema,
  updateSyllabusSchema,
  updateTopicSchema,
} from '../validators/admin-academic.validators';
import {
  createEducationCategorySchema,
  createExamAuthoritySchema,
  createInstitutionSchema,
  createLevelV2Schema,
  createProgramSchema,
  createSessionSchema,
  createSubjectV2Schema,
  idParamsSchema,
  listAuthoritiesQuerySchema,
  listCategoriesQuerySchema,
  listInstitutionsQuerySchema,
  listLevelsV2QuerySchema,
  listProgramsQuerySchema,
  listSessionsQuerySchema,
  listSubjectsV2QuerySchema,
  updateEducationCategorySchema,
  updateExamAuthoritySchema,
  updateInstitutionSchema,
  updateLevelV2Schema,
  updateProgramSchema,
  updateSessionSchema,
  updateSubjectV2Schema,
} from '../validators/admin-academic-v2.validators';

/**
 * Admin academic structure routes (upgraded PYQ v2 + backward-compatible v1 endpoints).
 */
const router = Router();
router.use(authenticate);

const read = authorize(Permission.PYQ_ACADEMIC_READ);
const write = authorize(Permission.PYQ_ACADEMIC_WRITE);

// ─── Education Categories ───────────────────────────────────────────────────
router.get(
  '/education-categories',
  read,
  validateRequest({ query: listCategoriesQuerySchema }),
  v2Ctrl.listCategories
);
router.get(
  '/education-categories/:id',
  read,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.getCategory
);
router.post(
  '/education-categories',
  write,
  validateRequest({ body: createEducationCategorySchema }),
  v2Ctrl.createCategory
);
router.patch(
  '/education-categories/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateEducationCategorySchema }),
  v2Ctrl.updateCategory
);
router.post(
  '/education-categories/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveCategory
);
router.post(
  '/education-categories/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateCategory
);

// ─── Exam Authorities (Boards / Universities / Conducting Bodies) ───────────
router.get(
  '/exam-authorities',
  read,
  validateRequest({ query: listAuthoritiesQuerySchema }),
  v2Ctrl.listAuthorities
);
router.get(
  '/exam-authorities/:id',
  read,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.getAuthority
);
router.post(
  '/exam-authorities',
  write,
  validateRequest({ body: createExamAuthoritySchema }),
  v2Ctrl.createAuthority
);
router.patch(
  '/exam-authorities/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateExamAuthoritySchema }),
  v2Ctrl.updateAuthority
);
router.post(
  '/exam-authorities/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveAuthority
);
router.post(
  '/exam-authorities/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateAuthority
);

// ─── Institutions (Schools / Colleges / Universities) ───────────────────────
router.get(
  '/institutions',
  read,
  validateRequest({ query: listInstitutionsQuerySchema }),
  v2Ctrl.listInstitutions
);
router.get(
  '/institutions/:id',
  read,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.getInstitution
);
router.post(
  '/institutions',
  write,
  validateRequest({ body: createInstitutionSchema }),
  v2Ctrl.createInstitution
);
router.patch(
  '/institutions/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateInstitutionSchema }),
  v2Ctrl.updateInstitution
);
router.post(
  '/institutions/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveInstitution
);
router.post(
  '/institutions/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateInstitution
);

// ─── Programs / Degrees ─────────────────────────────────────────────────────
router.get(
  '/programs',
  read,
  validateRequest({ query: listProgramsQuerySchema }),
  v2Ctrl.listPrograms
);
router.get(
  '/programs/:id',
  read,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.getProgram
);
router.post(
  '/programs',
  write,
  validateRequest({ body: createProgramSchema }),
  v2Ctrl.createProgram
);
router.patch(
  '/programs/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateProgramSchema }),
  v2Ctrl.updateProgram
);
router.post(
  '/programs/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveProgram
);
router.post(
  '/programs/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateProgram
);

// ─── Academic Levels (Classes / Years / Semesters / Exam Levels) ────────────
router.post(
  '/academic-levels',
  write,
  validateRequest({ body: createLevelV2Schema }),
  v2Ctrl.createLevel
);
router.get(
  '/academic-levels',
  read,
  validateRequest({ query: listLevelsV2QuerySchema }),
  v2Ctrl.listLevels
);
router.get(
  '/academic-levels/:levelId',
  read,
  validateRequest({ params: academicLevelIdParamsSchema }),
  ctrl.getAcademicLevel
);
router.patch(
  '/academic-levels/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateLevelV2Schema }),
  v2Ctrl.updateLevel
);
router.post(
  '/academic-levels/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveLevel
);
router.post(
  '/academic-levels/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateLevel
);

// ─── Academic Sessions (e.g. 2024-2027) ─────────────────────────────────────
router.get(
  '/academic-sessions',
  read,
  validateRequest({ query: listSessionsQuerySchema }),
  v2Ctrl.listSessions
);
router.get(
  '/academic-sessions/:id',
  read,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.getSession
);
router.post(
  '/academic-sessions',
  write,
  validateRequest({ body: createSessionSchema }),
  v2Ctrl.createSession
);
router.patch(
  '/academic-sessions/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateSessionSchema }),
  v2Ctrl.updateSession
);
router.post(
  '/academic-sessions/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveSession
);
router.post(
  '/academic-sessions/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateSession
);

// ─── Subjects (v2 context-scoped + legacy exam-scoped) ──────────────────────
router.post(
  '/subjects',
  write,
  validateRequest({ body: createSubjectV2Schema }),
  v2Ctrl.createSubject
);
router.get(
  '/subjects',
  read,
  validateRequest({ query: listSubjectsV2QuerySchema }),
  v2Ctrl.listSubjects
);
router.get(
  '/subjects/:subjectId',
  read,
  validateRequest({ params: subjectIdParamsSchema }),
  ctrl.getSubject
);
router.patch(
  '/subjects/:id',
  write,
  validateRequest({ params: idParamsSchema, body: updateSubjectV2Schema }),
  v2Ctrl.updateSubject
);
router.post(
  '/subjects/:id/archive',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.archiveSubject
);
router.post(
  '/subjects/:id/activate',
  write,
  validateRequest({ params: idParamsSchema }),
  v2Ctrl.activateSubject
);

// ─── Legacy Exams / Syllabi / Chapters / Topics (preserved for migration) ───
router.post('/exams', write, validateRequest({ body: createExamSchema }), ctrl.createExam);
router.get('/exams', read, validateRequest({ query: listExamsQuerySchema }), ctrl.listExams);
router.get(
  '/exams/:examId',
  read,
  validateRequest({ params: examIdParamsSchema }),
  ctrl.getExam
);
router.patch(
  '/exams/:examId',
  write,
  validateRequest({ params: examIdParamsSchema, body: updateExamSchema }),
  ctrl.updateExam
);
router.post(
  '/exams/:examId/archive',
  write,
  validateRequest({ params: examIdParamsSchema }),
  ctrl.archiveExam
);

router.post(
  '/syllabi',
  write,
  validateRequest({ body: createSyllabusSchema }),
  ctrl.createSyllabus
);
router.get(
  '/syllabi',
  read,
  validateRequest({ query: listSyllabiQuerySchema }),
  ctrl.listSyllabi
);
router.get(
  '/syllabi/:syllabusId',
  read,
  validateRequest({ params: syllabusIdParamsSchema }),
  ctrl.getSyllabus
);
router.patch(
  '/syllabi/:syllabusId',
  write,
  validateRequest({ params: syllabusIdParamsSchema, body: updateSyllabusSchema }),
  ctrl.updateSyllabus
);
router.post(
  '/syllabi/:syllabusId/archive',
  write,
  validateRequest({ params: syllabusIdParamsSchema }),
  ctrl.archiveSyllabus
);

router.post(
  '/pyq/chapters',
  write,
  validateRequest({ body: createChapterSchema }),
  ctrl.createChapter
);
router.get(
  '/pyq/chapters',
  read,
  validateRequest({ query: listChaptersQuerySchema }),
  ctrl.listChapters
);
router.get(
  '/pyq/chapters/:chapterId',
  read,
  validateRequest({ params: chapterIdParamsSchema }),
  ctrl.getChapter
);
router.patch(
  '/pyq/chapters/:chapterId',
  write,
  validateRequest({ params: chapterIdParamsSchema, body: updateChapterSchema }),
  ctrl.updateChapter
);
router.post(
  '/pyq/chapters/:chapterId/archive',
  write,
  validateRequest({ params: chapterIdParamsSchema }),
  ctrl.archiveChapter
);

router.post(
  '/pyq/topics',
  write,
  validateRequest({ body: createTopicSchema }),
  ctrl.createTopic
);
router.get(
  '/pyq/topics',
  read,
  validateRequest({ query: listTopicsQuerySchema }),
  ctrl.listTopics
);
router.get(
  '/pyq/topics/:topicId',
  read,
  validateRequest({ params: topicIdParamsSchema }),
  ctrl.getTopic
);
router.patch(
  '/pyq/topics/:topicId',
  write,
  validateRequest({ params: topicIdParamsSchema, body: updateTopicSchema }),
  ctrl.updateTopic
);
router.post(
  '/pyq/topics/:topicId/archive',
  write,
  validateRequest({ params: topicIdParamsSchema }),
  ctrl.archiveTopic
);

router.get(
  '/academic-structure',
  read,
  validateRequest({ query: academicStructureQuerySchema }),
  ctrl.getAcademicStructure
);

export default router;
