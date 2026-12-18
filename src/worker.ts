import { Worker } from 'bullmq';
import { loadEnv } from './config/env';
import { connectDatabase, disconnectDatabase } from './config/database';
import { connectRedis, disconnectRedis } from './config/redis';
import {
  BOOK_PROCESS_JOB,
  BOOK_QUEUE_NAME,
  CHAPTER_CONTENT_QUEUE_NAME,
  CHAPTER_GENERATE_PDF_JOB,
  CHAPTER_PROCESS_IMAGE_JOB,
  CHAPTER_PROCESS_PDF_JOB,
  CHAPTER_REGENERATE_PDF_JOB,
} from './constants/ebook.constants';
import {
  PROCESS_QUESTION_IMPORT_JOB,
  PYQ_IMPORT_QUEUE_NAME,
} from './constants/pyq.constants';
import {
  QUIZ_DEADLINE_QUEUE_NAME,
  QUIZ_RECONCILE_EXPIRED_JOB,
  QUIZ_SET_DEADLINE_JOB,
  QUIZ_SET_START_REMINDER_JOB,
} from './constants/quiz.constants';
import {
  closeBookQueues,
  ensureQuizReconciliationJob,
  getBullmqConnection,
  type ProcessBookVersionJobData,
  type ProcessQuestionImportJobData,
  type QuizSetDeadlineJobData,
  type QuizSetStartReminderJobData,
} from './infrastructure/queues/bullmq';
import { processBookVersionJob } from './modules/ebooks/workers/book-processor';
import {
  processChapterSourceJob,
  regenerateChapterFinalPdf,
  type ChapterContentJobData,
} from './modules/ebooks/workers/chapter-content-processor';
import { processQuestionImportJob } from './modules/pyq/workers/question-import-processor';
import {
  processQuizSetDeadline,
  reconcileExpiredQuizAttempts,
} from './modules/quiz/workers/quiz-deadline.processor';
import {
  processQuizSetStartReminder,
  reconcileQuizStartReminders,
} from './modules/quiz/services/quiz-start-reminder.service';

async function main(): Promise<void> {
  const env = loadEnv();
  await connectDatabase();
  await connectRedis();

  const bookWorker = new Worker<ProcessBookVersionJobData>(
    BOOK_QUEUE_NAME,
    async (job) => {
      if (job.name !== BOOK_PROCESS_JOB) return;
      await processBookVersionJob(job.data);
    },
    {
      connection: getBullmqConnection(),
      concurrency: 2,
    }
  );

  const chapterWorker = new Worker<ChapterContentJobData>(
    CHAPTER_CONTENT_QUEUE_NAME,
    async (job) => {
      if (
        job.name === CHAPTER_PROCESS_PDF_JOB ||
        job.name === CHAPTER_PROCESS_IMAGE_JOB
      ) {
        await processChapterSourceJob(job.data);
        return;
      }
      if (
        job.name === CHAPTER_GENERATE_PDF_JOB ||
        job.name === CHAPTER_REGENERATE_PDF_JOB
      ) {
        await regenerateChapterFinalPdf(job.data);
        return;
      }
    },
    {
      connection: getBullmqConnection(),
      concurrency: 1,
    }
  );

  const onDone = (label: string) => (job: { id?: string }) => {
    console.info(`[worker:${label}] completed job ${job.id}`);
  };
  const onFail = (label: string) => (job: { id?: string } | undefined, err: Error) => {
    console.error(`[worker:${label}] failed job ${job?.id}:`, err.message);
  };

  const pyqImportWorker = new Worker<ProcessQuestionImportJobData>(
    PYQ_IMPORT_QUEUE_NAME,
    async (job) => {
      if (job.name !== PROCESS_QUESTION_IMPORT_JOB) return;
      await processQuestionImportJob(job.data);
    },
    {
      connection: getBullmqConnection(),
      concurrency: 1,
    }
  );

  const quizDeadlineWorker = new Worker<QuizSetDeadlineJobData | QuizSetStartReminderJobData>(
    QUIZ_DEADLINE_QUEUE_NAME,
    async (job) => {
      if (job.name === QUIZ_SET_DEADLINE_JOB) {
        const data = job.data as QuizSetDeadlineJobData;
        const summary = await processQuizSetDeadline(data.quizSetId);
        console.info(
          `[worker:quiz-deadline] set=${data.quizSetId} autoSubmitted=${summary.processed} failed=${summary.failed}`
        );
        return;
      }
      if (job.name === QUIZ_SET_START_REMINDER_JOB) {
        const data = job.data as QuizSetStartReminderJobData;
        const summary = await processQuizSetStartReminder(data.quizSetId);
        console.info(
          `[worker:quiz-start-reminder] set=${data.quizSetId} notified=${summary.notified} skipped=${summary.skipped}`
        );
        return;
      }
      if (job.name === QUIZ_RECONCILE_EXPIRED_JOB) {
        const summary = await reconcileExpiredQuizAttempts();
        if (summary.processed > 0 || summary.failed > 0) {
          console.info(
            `[worker:quiz-reconcile] autoSubmitted=${summary.processed} failed=${summary.failed}`
          );
        }
        const reminderSummary = await reconcileQuizStartReminders();
        if (reminderSummary.notified > 0) {
          console.info(
            `[worker:quiz-start-reminder-reconcile] sets=${reminderSummary.setsProcessed} notified=${reminderSummary.notified}`
          );
        }
      }
    },
    {
      connection: getBullmqConnection(),
      concurrency: 2,
    }
  );

  // Immediately recover any missed deadlines on worker startup, and register repeatable reconciliation.
  await reconcileExpiredQuizAttempts();
  await ensureQuizReconciliationJob();

  bookWorker.on('completed', onDone('book'));
  bookWorker.on('failed', onFail('book'));
  chapterWorker.on('completed', onDone('chapter'));
  chapterWorker.on('failed', onFail('chapter'));
  pyqImportWorker.on('completed', onDone('pyq-import'));
  pyqImportWorker.on('failed', onFail('pyq-import'));
  quizDeadlineWorker.on('completed', onDone('quiz-deadline'));
  quizDeadlineWorker.on('failed', onFail('quiz-deadline'));

  console.info(`[worker] ebook + pyq + quiz-deadline workers started (${env.NODE_ENV})`);

  const shutdown = async (signal: string) => {
    console.info(`[worker] received ${signal}, shutting down`);
    await bookWorker.close();
    await chapterWorker.close();
    await pyqImportWorker.close();
    await quizDeadlineWorker.close();
    await closeBookQueues();
    await disconnectRedis();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[worker] failed to start:', error instanceof Error ? error.message : error);
  process.exit(1);
});
