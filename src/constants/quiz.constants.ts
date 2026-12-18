export const QuizSetStatus = {
  DRAFT: 'DRAFT',
  PUBLISHED: 'PUBLISHED',
  ARCHIVED: 'ARCHIVED',
} as const;
export type QuizSetStatus = (typeof QuizSetStatus)[keyof typeof QuizSetStatus];
export const QUIZ_SET_STATUSES = Object.values(QuizSetStatus);

export const QuizAvailabilityStatus = {
  UPCOMING: 'UPCOMING',
  LIVE: 'LIVE',
  COMPLETED: 'COMPLETED',
} as const;
export type QuizAvailabilityStatus =
  (typeof QuizAvailabilityStatus)[keyof typeof QuizAvailabilityStatus];
export const QUIZ_AVAILABILITY_STATUSES = Object.values(QuizAvailabilityStatus);

export const QuizDifficulty = {
  EASY: 'EASY',
  MEDIUM: 'MEDIUM',
  HARD: 'HARD',
  MIXED: 'MIXED',
} as const;
export type QuizDifficulty = (typeof QuizDifficulty)[keyof typeof QuizDifficulty];
export const QUIZ_DIFFICULTIES = Object.values(QuizDifficulty);

export const QuizQuestionType = {
  MCQ_SINGLE: 'MCQ_SINGLE',
} as const;
export type QuizQuestionType = (typeof QuizQuestionType)[keyof typeof QuizQuestionType];
export const QUIZ_QUESTION_TYPES = Object.values(QuizQuestionType);

export const QuizLanguage = {
  EN: 'en',
  HI: 'hi',
} as const;
export type QuizLanguage = (typeof QuizLanguage)[keyof typeof QuizLanguage];
export const QUIZ_LANGUAGES = Object.values(QuizLanguage);

export const ResultVisibility = {
  IMMEDIATE: 'IMMEDIATE',
  AFTER_END_TIME: 'AFTER_END_TIME',
  MANUAL: 'MANUAL',
} as const;
export type ResultVisibility = (typeof ResultVisibility)[keyof typeof ResultVisibility];
export const RESULT_VISIBILITIES = Object.values(ResultVisibility);

export const AnswerReviewPolicy = {
  NEVER: 'NEVER',
  AFTER_SUBMIT: 'AFTER_SUBMIT',
  AFTER_END_TIME: 'AFTER_END_TIME',
} as const;
export type AnswerReviewPolicy = (typeof AnswerReviewPolicy)[keyof typeof AnswerReviewPolicy];
export const ANSWER_REVIEW_POLICIES = Object.values(AnswerReviewPolicy);

export const ExplanationVisibility = {
  NEVER: 'NEVER',
  AFTER_SUBMIT: 'AFTER_SUBMIT',
  AFTER_END_TIME: 'AFTER_END_TIME',
} as const;
export type ExplanationVisibility =
  (typeof ExplanationVisibility)[keyof typeof ExplanationVisibility];
export const EXPLANATION_VISIBILITIES = Object.values(ExplanationVisibility);

export const QuizAttemptStatus = {
  IN_PROGRESS: 'IN_PROGRESS',
  SUBMITTED: 'SUBMITTED',
  AUTO_SUBMITTED: 'AUTO_SUBMITTED',
  EXPIRED: 'EXPIRED',
} as const;
export type QuizAttemptStatus = (typeof QuizAttemptStatus)[keyof typeof QuizAttemptStatus];
export const QUIZ_ATTEMPT_STATUSES = Object.values(QuizAttemptStatus);

export const QuizAnswerStatus = {
  UNVISITED: 'UNVISITED',
  SKIPPED: 'SKIPPED',
  ANSWERED: 'ANSWERED',
  MARKED_FOR_REVIEW: 'MARKED_FOR_REVIEW',
  ANSWERED_AND_MARKED: 'ANSWERED_AND_MARKED',
} as const;
export type QuizAnswerStatus = (typeof QuizAnswerStatus)[keyof typeof QuizAnswerStatus];
export const QUIZ_ANSWER_STATUSES = Object.values(QuizAnswerStatus);

export const QUIZ_DEADLINE_QUEUE_NAME = 'quiz-deadline';
export const QUIZ_SET_DEADLINE_JOB = 'quiz:set-deadline';
export const QUIZ_RECONCILE_EXPIRED_JOB = 'quiz:reconcile-expired';
export const QUIZ_SET_START_REMINDER_JOB = 'quiz:set-start-reminder';

/** Notify joined students this many ms before startAt (in-app now; push/email later). */
export const QUIZ_START_REMINDER_LEAD_MS = 5 * 60 * 1000;

/** Maximum interval attributed to a single heartbeat/session gap so idle/backgrounded tabs don't inflate time. */
export const QUIZ_HEARTBEAT_MAX_DELTA_MS = 60_000;
export const QUIZ_SESSION_MAX_DURATION_MS = 3_600_000;
export const QUIZ_MAX_PROCESSED_EVENT_IDS = 100;
export const QUIZ_LEADERBOARD_CACHE_TTL_SECONDS = 60;
export const QUIZ_ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
] as const;
