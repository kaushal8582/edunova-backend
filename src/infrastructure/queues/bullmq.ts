import { Queue, type ConnectionOptions, type JobsOptions } from 'bullmq';
import IORedis from 'ioredis';
import { getEnv, isTest } from '../../config/env';
import {
  BOOK_PROCESS_JOB,
  BOOK_QUEUE_NAME,
  CHAPTER_CONTENT_QUEUE_NAME,
  CHAPTER_GENERATE_PDF_JOB,
  CHAPTER_PROCESS_IMAGE_JOB,
  CHAPTER_PROCESS_PDF_JOB,
  CHAPTER_REGENERATE_PDF_JOB,
} from '../../constants/ebook.constants';
import {
  PROCESS_QUESTION_IMPORT_JOB,
  PYQ_IMPORT_QUEUE_NAME,
} from '../../constants/pyq.constants';
import {
  QUIZ_DEADLINE_QUEUE_NAME,
  QUIZ_RECONCILE_EXPIRED_JOB,
  QUIZ_SET_DEADLINE_JOB,
  QUIZ_SET_START_REMINDER_JOB,
  QUIZ_START_REMINDER_LEAD_MS,
} from '../../constants/quiz.constants';
import type { ChapterContentJobData } from '../../modules/ebooks/workers/chapter-content-processor';

let connection: IORedis | null = null;
let bookQueue: Queue | null = null;
let chapterQueue: Queue | null = null;
let pyqImportQueue: Queue | null = null;
let quizDeadlineQueue: Queue | null = null;

export interface QuizSetDeadlineJobData {
  quizSetId: string;
  scheduleVersion: number;
  endAt: string;
}

export interface QuizSetStartReminderJobData {
  quizSetId: string;
  scheduleVersion: number;
  startAt: string;
}

export interface ProcessQuestionImportJobData {
  importJobId: string;
  paperId: string;
  requestedBy?: string;
}

export function getBullmqConnection(): ConnectionOptions {
  if (!connection) {
    const env = getEnv();
    connection = new IORedis(env.REDIS_URL, {
      maxRetriesPerRequest: null,
      enableReadyCheck: true,
      lazyConnect: true,
    });
  }
  return connection as unknown as ConnectionOptions;
}

export function getBookProcessingQueue(): Queue {
  if (bookQueue) return bookQueue;
  bookQueue = new Queue(BOOK_QUEUE_NAME, {
    connection: getBullmqConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  });
  return bookQueue;
}

export function getChapterContentQueue(): Queue {
  if (chapterQueue) return chapterQueue;
  chapterQueue = new Queue(CHAPTER_CONTENT_QUEUE_NAME, {
    connection: getBullmqConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  });
  return chapterQueue;
}

export interface ProcessBookVersionJobData {
  bookId: string;
  versionId: string;
  requestedBy?: string;
}

export async function enqueueBookVersionProcessing(
  data: ProcessBookVersionJobData,
  options?: JobsOptions
): Promise<string | null> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return null;
  }

  const queue = getBookProcessingQueue();
  const jobId = `book-version-${data.versionId}`;
  const job = await queue.add(BOOK_PROCESS_JOB, data, {
    jobId,
    ...options,
  });
  return job.id ?? jobId;
}

export async function enqueueChapterContentJob(
  jobName:
    | typeof CHAPTER_PROCESS_PDF_JOB
    | typeof CHAPTER_PROCESS_IMAGE_JOB
    | typeof CHAPTER_GENERATE_PDF_JOB
    | typeof CHAPTER_REGENERATE_PDF_JOB,
  data: ChapterContentJobData,
  options?: JobsOptions
): Promise<string | null> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return null;
  }

  const queue = getChapterContentQueue();
  const jobId =
    options?.jobId ||
    `chapter-${data.chapterId}-${jobName}-${data.sourceFileId || 'all'}-${Date.now()}`;
  const job = await queue.add(jobName, data, {
    jobId: String(jobId),
    ...options,
  });
  return job.id ?? String(jobId);
}

export function getPyqImportQueue(): Queue {
  if (pyqImportQueue) return pyqImportQueue;
  pyqImportQueue = new Queue(PYQ_IMPORT_QUEUE_NAME, {
    connection: getBullmqConnection(),
    defaultJobOptions: {
      attempts: 3,
      backoff: { type: 'exponential', delay: 5000 },
      removeOnComplete: 100,
      removeOnFail: 200,
    },
  });
  return pyqImportQueue;
}

/**
 * Returns null when queues are disabled (tests / DISABLE_BOOK_QUEUE) so callers
 * can process inline — same pattern as ebook chapter jobs.
 */
export async function enqueueQuestionImportJob(
  data: ProcessQuestionImportJobData,
  options?: JobsOptions
): Promise<string | null> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return null;
  }

  const queue = getPyqImportQueue();
  const jobId = options?.jobId || `pyq-import-${data.importJobId}`;
  const job = await queue.add(PROCESS_QUESTION_IMPORT_JOB, data, {
    jobId: String(jobId),
    ...options,
  });
  return job.id ?? String(jobId);
}

export function getQuizDeadlineQueue(): Queue {
  if (quizDeadlineQueue) return quizDeadlineQueue;
  quizDeadlineQueue = new Queue(QUIZ_DEADLINE_QUEUE_NAME, {
    connection: getBullmqConnection(),
    defaultJobOptions: {
      attempts: 5,
      backoff: { type: 'exponential', delay: 3000 },
      removeOnComplete: 200,
      removeOnFail: 500,
    },
  });
  return quizDeadlineQueue;
}

export async function scheduleQuizSetDeadlineJob(params: {
  quizSetId: string;
  scheduleVersion: number;
  endAt: Date;
}): Promise<string | null> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return null;
  }

  const queue = getQuizDeadlineQueue();
  const jobId = `quiz-deadline-${params.quizSetId}-v${params.scheduleVersion}`;
  const delay = Math.max(0, params.endAt.getTime() - Date.now());

  // Remove any stale job with the same ID before re-scheduling.
  try {
    const existing = await queue.getJob(jobId);
    if (existing) {
      await existing.remove();
    }
  } catch {
    // Ignore if already active or missing.
  }

  const job = await queue.add(
    QUIZ_SET_DEADLINE_JOB,
    {
      quizSetId: params.quizSetId,
      scheduleVersion: params.scheduleVersion,
      endAt: params.endAt.toISOString(),
    } satisfies QuizSetDeadlineJobData,
    {
      jobId,
      delay,
    }
  );
  return job.id ?? jobId;
}

export async function cancelQuizSetDeadlineJob(
  quizSetId: string,
  scheduleVersion: number
): Promise<void> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return;
  }
  try {
    const queue = getQuizDeadlineQueue();
    const job = await queue.getJob(`quiz-deadline-${quizSetId}-v${scheduleVersion}`);
    if (job) {
      await job.remove();
    }
  } catch {
    // Best effort cancellation.
  }
}

export async function ensureQuizReconciliationJob(): Promise<void> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return;
  }
  const queue = getQuizDeadlineQueue();
  await queue.upsertJobScheduler(
    'quiz-reconcile-repeatable',
    { every: env.QUIZ_RECONCILE_INTERVAL_MS },
    { name: QUIZ_RECONCILE_EXPIRED_JOB, data: {} }
  );
}

export async function scheduleQuizSetStartReminderJob(params: {
  quizSetId: string;
  scheduleVersion: number;
  startAt: Date;
}): Promise<string | null> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return null;
  }

  const remindAt = params.startAt.getTime() - QUIZ_START_REMINDER_LEAD_MS;
  const delay = Math.max(0, remindAt - Date.now());
  // If already past start, skip scheduling.
  if (Date.now() >= params.startAt.getTime()) {
    return null;
  }

  const queue = getQuizDeadlineQueue();
  const jobId = `quiz-start-reminder-${params.quizSetId}-v${params.scheduleVersion}`;

  try {
    const existing = await queue.getJob(jobId);
    if (existing) {
      await existing.remove();
    }
  } catch {
    // Ignore if already active or missing.
  }

  const job = await queue.add(
    QUIZ_SET_START_REMINDER_JOB,
    {
      quizSetId: params.quizSetId,
      scheduleVersion: params.scheduleVersion,
      startAt: params.startAt.toISOString(),
    } satisfies QuizSetStartReminderJobData,
    {
      jobId,
      delay,
    }
  );
  return job.id ?? jobId;
}

export async function cancelQuizSetStartReminderJob(
  quizSetId: string,
  scheduleVersion: number
): Promise<void> {
  const env = getEnv();
  if (env.DISABLE_BOOK_QUEUE === true || isTest()) {
    return;
  }
  try {
    const queue = getQuizDeadlineQueue();
    const job = await queue.getJob(`quiz-start-reminder-${quizSetId}-v${scheduleVersion}`);
    if (job) {
      await job.remove();
    }
  } catch {
    // Best effort cancellation.
  }
}

export async function closeBookQueues(): Promise<void> {
  if (bookQueue) {
    await bookQueue.close();
    bookQueue = null;
  }
  if (chapterQueue) {
    await chapterQueue.close();
    chapterQueue = null;
  }
  if (pyqImportQueue) {
    await pyqImportQueue.close();
    pyqImportQueue = null;
  }
  if (quizDeadlineQueue) {
    await quizDeadlineQueue.close();
    quizDeadlineQueue = null;
  }
  if (connection) {
    await connection.quit();
    connection = null;
  }
}
