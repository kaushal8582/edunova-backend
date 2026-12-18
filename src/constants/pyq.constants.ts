/**
 * PYQ / Question Bank domain enums.
 * Keep module-specific (not shared auth/ebook) constants here.
 */

// ─── Academic structure ─────────────────────────────────────────────────────

export const ExamCategory = {
  SCHOOL: 'SCHOOL',
  COMPETITIVE: 'COMPETITIVE',
} as const;
export type ExamCategory = (typeof ExamCategory)[keyof typeof ExamCategory];
export const EXAM_CATEGORIES = Object.values(ExamCategory);

export const ExamStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type ExamStatus = (typeof ExamStatus)[keyof typeof ExamStatus];
export const EXAM_STATUSES = Object.values(ExamStatus);

export const AcademicLevelType = {
  CLASS: 'CLASS',
  GRADE: 'GRADE',
  YEAR: 'YEAR',
  SEMESTER: 'SEMESTER',
  EXAM_LEVEL: 'EXAM_LEVEL',
  OTHER: 'OTHER',
} as const;
export type AcademicLevelType = (typeof AcademicLevelType)[keyof typeof AcademicLevelType];
export const ACADEMIC_LEVEL_TYPES = Object.values(AcademicLevelType);

// ─── Upgraded PYQ v2 academic master enums ──────────────────────────────────

export const EducationCategoryName = {
  SCHOOL: 'SCHOOL',
  COLLEGE: 'COLLEGE',
  PROFESSIONAL: 'PROFESSIONAL',
  COMPETITIVE: 'COMPETITIVE',
} as const;
export type EducationCategoryName =
  (typeof EducationCategoryName)[keyof typeof EducationCategoryName];
export const EDUCATION_CATEGORY_NAMES = Object.values(EducationCategoryName);

export const ExamAuthorityType = {
  SCHOOL_BOARD: 'SCHOOL_BOARD',
  UNIVERSITY: 'UNIVERSITY',
  EXAM_CONDUCTING_BODY: 'EXAM_CONDUCTING_BODY',
  PROFESSIONAL_COUNCIL: 'PROFESSIONAL_COUNCIL',
} as const;
export type ExamAuthorityType =
  (typeof ExamAuthorityType)[keyof typeof ExamAuthorityType];
export const EXAM_AUTHORITY_TYPES = Object.values(ExamAuthorityType);

export const InstitutionType = {
  SCHOOL: 'SCHOOL',
  COLLEGE: 'COLLEGE',
  UNIVERSITY: 'UNIVERSITY',
  OTHER: 'OTHER',
} as const;
export type InstitutionType =
  (typeof InstitutionType)[keyof typeof InstitutionType];
export const INSTITUTION_TYPES = Object.values(InstitutionType);

export const ProgramType = {
  UG: 'UG',
  PG: 'PG',
  DIPLOMA: 'DIPLOMA',
  CERTIFICATE: 'CERTIFICATE',
  DOCTORATE: 'DOCTORATE',
  PROFESSIONAL: 'PROFESSIONAL',
  OTHER: 'OTHER',
} as const;
export type ProgramType = (typeof ProgramType)[keyof typeof ProgramType];
export const PROGRAM_TYPES = Object.values(ProgramType);

export const AcademicEntityStatus = {
  ACTIVE: 'ACTIVE',
  INACTIVE: 'INACTIVE',
} as const;
export type AcademicEntityStatus =
  (typeof AcademicEntityStatus)[keyof typeof AcademicEntityStatus];
export const ACADEMIC_ENTITY_STATUSES = Object.values(AcademicEntityStatus);

export const SyllabusStatus = {
  DRAFT: 'DRAFT',
  ACTIVE: 'ACTIVE',
  ARCHIVED: 'ARCHIVED',
} as const;
export type SyllabusStatus = (typeof SyllabusStatus)[keyof typeof SyllabusStatus];
export const SYLLABUS_STATUSES = Object.values(SyllabusStatus);

// ─── Question papers ────────────────────────────────────────────────────────

export const QuestionPaperSource = {
  OFFICIAL: 'OFFICIAL',
  ADMIN_CREATED: 'ADMIN_CREATED',
  OTHER: 'OTHER',
} as const;
export type QuestionPaperSource =
  (typeof QuestionPaperSource)[keyof typeof QuestionPaperSource];
export const QUESTION_PAPER_SOURCES = Object.values(QuestionPaperSource);

export const QuestionPaperStatus = {
  DRAFT: 'DRAFT',
  IMPORTING: 'IMPORTING',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type QuestionPaperStatus =
  (typeof QuestionPaperStatus)[keyof typeof QuestionPaperStatus];
export const QUESTION_PAPER_STATUSES = Object.values(QuestionPaperStatus);

// ─── Questions ──────────────────────────────────────────────────────────────

export const QuestionSourceType = {
  OFFICIAL_PYQ: 'OFFICIAL_PYQ',
  ADMIN_CREATED: 'ADMIN_CREATED',
  AI_GENERATED: 'AI_GENERATED',
  IMPORTED: 'IMPORTED',
} as const;
export type QuestionSourceType =
  (typeof QuestionSourceType)[keyof typeof QuestionSourceType];
export const QUESTION_SOURCE_TYPES = Object.values(QuestionSourceType);

export const QuestionType = {
  SINGLE_CHOICE: 'SINGLE_CHOICE',
  MULTIPLE_CHOICE: 'MULTIPLE_CHOICE',
  NUMERICAL: 'NUMERICAL',
  INTEGER: 'INTEGER',
  TRUE_FALSE: 'TRUE_FALSE',
  FILL_BLANK: 'FILL_BLANK',
  MATCH: 'MATCH',
  ASSERTION_REASON: 'ASSERTION_REASON',
  SHORT_ANSWER: 'SHORT_ANSWER',
  LONG_ANSWER: 'LONG_ANSWER',
  PASSAGE_BASED: 'PASSAGE_BASED',
  DIAGRAM_BASED: 'DIAGRAM_BASED',
} as const;
export type QuestionType = (typeof QuestionType)[keyof typeof QuestionType];
export const QUESTION_TYPES = Object.values(QuestionType);

export const QuestionContentFormat = {
  RICH_TEXT: 'RICH_TEXT',
  MATH_MARKDOWN: 'MATH_MARKDOWN',
} as const;
export type QuestionContentFormat =
  (typeof QuestionContentFormat)[keyof typeof QuestionContentFormat];
export const QUESTION_CONTENT_FORMATS = Object.values(QuestionContentFormat);

export const QuestionAssetKind = {
  IMAGE: 'IMAGE',
  DIAGRAM: 'DIAGRAM',
} as const;
export type QuestionAssetKind = (typeof QuestionAssetKind)[keyof typeof QuestionAssetKind];
export const QUESTION_ASSET_KINDS = Object.values(QuestionAssetKind);

export const QuestionDifficulty = {
  VERY_EASY: 'VERY_EASY',
  EASY: 'EASY',
  MEDIUM: 'MEDIUM',
  HARD: 'HARD',
  VERY_HARD: 'VERY_HARD',
} as const;
export type QuestionDifficulty =
  (typeof QuestionDifficulty)[keyof typeof QuestionDifficulty];
export const QUESTION_DIFFICULTIES = Object.values(QuestionDifficulty);

export const CognitiveLevel = {
  REMEMBER: 'REMEMBER',
  UNDERSTAND: 'UNDERSTAND',
  APPLY: 'APPLY',
  ANALYZE: 'ANALYZE',
  EVALUATE: 'EVALUATE',
  CREATE: 'CREATE',
} as const;
export type CognitiveLevel = (typeof CognitiveLevel)[keyof typeof CognitiveLevel];
export const COGNITIVE_LEVELS = Object.values(CognitiveLevel);

export const QuestionStatus = {
  DRAFT: 'DRAFT',
  UNDER_REVIEW: 'UNDER_REVIEW',
  APPROVED: 'APPROVED',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
  REJECTED: 'REJECTED',
} as const;
export type QuestionStatus = (typeof QuestionStatus)[keyof typeof QuestionStatus];
export const QUESTION_STATUSES = Object.values(QuestionStatus);

export const SolutionVerificationStatus = {
  PENDING: 'PENDING',
  AI_DRAFT: 'AI_DRAFT',
  UNDER_REVIEW: 'UNDER_REVIEW',
  VERIFIED: 'VERIFIED',
  REJECTED: 'REJECTED',
} as const;
export type SolutionVerificationStatus =
  (typeof SolutionVerificationStatus)[keyof typeof SolutionVerificationStatus];
export const SOLUTION_VERIFICATION_STATUSES = Object.values(SolutionVerificationStatus);

export const SolutionSource = {
  ADMIN: 'ADMIN',
  AI_GENERATED: 'AI_GENERATED',
  IMPORTED: 'IMPORTED',
  OFFICIAL: 'OFFICIAL',
} as const;
export type SolutionSource = (typeof SolutionSource)[keyof typeof SolutionSource];
export const SOLUTION_SOURCES = Object.values(SolutionSource);

export const QuestionAssetType = {
  QUESTION_IMAGE: 'QUESTION_IMAGE',
  DIAGRAM: 'DIAGRAM',
  PASSAGE_IMAGE: 'PASSAGE_IMAGE',
  SOLUTION_DIAGRAM: 'SOLUTION_DIAGRAM',
  OPTION_IMAGE: 'OPTION_IMAGE',
  OTHER: 'OTHER',
} as const;
export type QuestionAssetType = (typeof QuestionAssetType)[keyof typeof QuestionAssetType];
export const QUESTION_ASSET_TYPES = Object.values(QuestionAssetType);

/** Objective types that require a typed answer configuration before approval. */
export const OBJECTIVE_QUESTION_TYPES: readonly QuestionType[] = [
  QuestionType.SINGLE_CHOICE,
  QuestionType.MULTIPLE_CHOICE,
  QuestionType.NUMERICAL,
  QuestionType.INTEGER,
  QuestionType.TRUE_FALSE,
  QuestionType.FILL_BLANK,
  QuestionType.MATCH,
  QuestionType.ASSERTION_REASON,
];

// ─── Import pipeline ────────────────────────────────────────────────────────

export const QuestionImportJobType = {
  PDF: 'PDF',
  IMAGES: 'IMAGES',
  MIXED: 'MIXED',
} as const;
export type QuestionImportJobType =
  (typeof QuestionImportJobType)[keyof typeof QuestionImportJobType];
export const QUESTION_IMPORT_JOB_TYPES = Object.values(QuestionImportJobType);

export const QuestionImportJobStatus = {
  PENDING_UPLOAD: 'PENDING_UPLOAD',
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  AWAITING_REVIEW: 'AWAITING_REVIEW',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;
export type QuestionImportJobStatus =
  (typeof QuestionImportJobStatus)[keyof typeof QuestionImportJobStatus];
export const QUESTION_IMPORT_JOB_STATUSES = Object.values(QuestionImportJobStatus);

export const QuestionImportFileType = {
  PDF: 'PDF',
  IMAGE: 'IMAGE',
} as const;
export type QuestionImportFileType =
  (typeof QuestionImportFileType)[keyof typeof QuestionImportFileType];
export const QUESTION_IMPORT_FILE_TYPES = Object.values(QuestionImportFileType);

export const QuestionImportFileStatus = {
  PENDING: 'PENDING',
  UPLOADED: 'UPLOADED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
} as const;
export type QuestionImportFileStatus =
  (typeof QuestionImportFileStatus)[keyof typeof QuestionImportFileStatus];
export const QUESTION_IMPORT_FILE_STATUSES = Object.values(QuestionImportFileStatus);

export const QuestionImportPageStatus = {
  PENDING: 'PENDING',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  FAILED: 'FAILED',
  SKIPPED: 'SKIPPED',
} as const;
export type QuestionImportPageStatus =
  (typeof QuestionImportPageStatus)[keyof typeof QuestionImportPageStatus];
export const QUESTION_IMPORT_PAGE_STATUSES = Object.values(QuestionImportPageStatus);

/** BullMQ */
export const PYQ_IMPORT_QUEUE_NAME = 'pyq-question-import';
export const PROCESS_QUESTION_IMPORT_JOB = 'PROCESS_QUESTION_IMPORT';

export const ALLOWED_PYQ_IMPORT_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_PYQ_IMPORT_IMAGE_EXTENSIONS = [
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
] as const;

// ─── Practice / attempts ────────────────────────────────────────────────────

export const PracticeTestType = {
  CHAPTER_PRACTICE: 'CHAPTER_PRACTICE',
  FULL_PAPER: 'FULL_PAPER',
  CUSTOM_PRACTICE: 'CUSTOM_PRACTICE',
  MOCK_TEST: 'MOCK_TEST',
} as const;
export type PracticeTestType = (typeof PracticeTestType)[keyof typeof PracticeTestType];
export const PRACTICE_TEST_TYPES = Object.values(PracticeTestType);

export const PracticeMode = {
  /** Show correctness after each answer save. */
  LEARNING: 'LEARNING',
  /** Hide keys until final submission. */
  EXAM: 'EXAM',
} as const;
export type PracticeMode = (typeof PracticeMode)[keyof typeof PracticeMode];
export const PRACTICE_MODES = Object.values(PracticeMode);

export const TestAttemptStatus = {
  IN_PROGRESS: 'IN_PROGRESS',
  SUBMITTED: 'SUBMITTED',
  EVALUATED: 'EVALUATED',
  EXPIRED: 'EXPIRED',
} as const;
export type TestAttemptStatus = (typeof TestAttemptStatus)[keyof typeof TestAttemptStatus];
export const TEST_ATTEMPT_STATUSES = Object.values(TestAttemptStatus);

export const QuestionAttemptStatus = {
  NOT_VISITED: 'NOT_VISITED',
  UNANSWERED: 'UNANSWERED',
  ANSWERED: 'ANSWERED',
  MARKED_FOR_REVIEW: 'MARKED_FOR_REVIEW',
  ANSWERED_AND_MARKED: 'ANSWERED_AND_MARKED',
} as const;
export type QuestionAttemptStatus =
  (typeof QuestionAttemptStatus)[keyof typeof QuestionAttemptStatus];
export const QUESTION_ATTEMPT_STATUSES = Object.values(QuestionAttemptStatus);

// ─── Bookmarks / reports / analytics ────────────────────────────────────────

export const QuestionReportReason = {
  INCORRECT_ANSWER: 'INCORRECT_ANSWER',
  INCORRECT_SOLUTION: 'INCORRECT_SOLUTION',
  TYPO: 'TYPO',
  IMAGE_PROBLEM: 'IMAGE_PROBLEM',
  WRONG_TOPIC: 'WRONG_TOPIC',
  OTHER: 'OTHER',
} as const;
export type QuestionReportReason =
  (typeof QuestionReportReason)[keyof typeof QuestionReportReason];
export const QUESTION_REPORT_REASONS = Object.values(QuestionReportReason);

export const QuestionReportStatus = {
  OPEN: 'OPEN',
  UNDER_REVIEW: 'UNDER_REVIEW',
  RESOLVED: 'RESOLVED',
  DISMISSED: 'DISMISSED',
} as const;
export type QuestionReportStatus =
  (typeof QuestionReportStatus)[keyof typeof QuestionReportStatus];
export const QUESTION_REPORT_STATUSES = Object.values(QuestionReportStatus);
