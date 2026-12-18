import { Types } from 'mongoose';
import {
  QuizSetStatus,
  QUIZ_START_REMINDER_LEAD_MS,
} from '../../../constants/quiz.constants';
import {
  InAppNotificationType,
} from '../../notifications/models/in-app-notification.model';
import { createInAppNotification } from '../../notifications/services/in-app-notification.service';
import { QuizJoin } from '../models/quiz-join.model';
import { QuizSet } from '../models/quiz-set.model';

function reminderDedupeKey(quizSetId: string, scheduleVersion: number) {
  return `quiz-start-reminder:${quizSetId}:v${scheduleVersion}`;
}

function formatStartLocal(startAt: Date, timezone?: string) {
  try {
    return startAt.toLocaleString('en-IN', {
      timeZone: timezone || 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return startAt.toISOString();
  }
}

export async function notifyJoinedStudentStartReminder(params: {
  studentId: string | Types.ObjectId;
  quizSetId: string;
  title: string;
  startAt: Date;
  timezone?: string;
  scheduleVersion: number;
  joinId?: string;
}): Promise<boolean> {
  const { created } = await createInAppNotification({
    userId: params.studentId,
    type: InAppNotificationType.QUIZ_START_REMINDER,
    title: 'Quiz starting soon',
    body: `"${params.title}" starts in about 5 minutes (${formatStartLocal(params.startAt, params.timezone)}). Get ready to attempt.`,
    data: {
      quizSetId: params.quizSetId,
      startAt: params.startAt.toISOString(),
      kind: 'QUIZ_START_REMINDER',
    },
    dedupeKey: reminderDedupeKey(params.quizSetId, params.scheduleVersion),
  });

  if (params.joinId) {
    await QuizJoin.updateOne(
      { _id: params.joinId, reminderSentAt: null },
      { $set: { reminderSentAt: new Date() } }
    );
  } else {
    await QuizJoin.updateOne(
      {
        quizSetId: new Types.ObjectId(params.quizSetId),
        studentId: new Types.ObjectId(String(params.studentId)),
        reminderSentAt: null,
      },
      { $set: { reminderSentAt: new Date() } }
    );
  }

  return created;
}

/**
 * Sends T−5 start reminders to all joiners who have not been notified yet.
 */
export async function processQuizSetStartReminder(
  quizSetId: string,
  now: Date = new Date()
): Promise<{ notified: number; skipped: number }> {
  const set = await QuizSet.findById(quizSetId).lean();
  if (!set || set.status !== QuizSetStatus.PUBLISHED) {
    return { notified: 0, skipped: 0 };
  }

  const startAt = new Date(set.startAt);
  const windowOpenAt = new Date(startAt.getTime() - QUIZ_START_REMINDER_LEAD_MS);

  // Only fire inside [startAt - 5m, startAt). After start, no reminder.
  if (now.getTime() < windowOpenAt.getTime() || now.getTime() >= startAt.getTime()) {
    return { notified: 0, skipped: 0 };
  }

  const joins = await QuizJoin.find({
    quizSetId: set._id,
    reminderSentAt: null,
  })
    .select('_id studentId')
    .lean();

  let notified = 0;
  let skipped = 0;
  for (const join of joins) {
    const created = await notifyJoinedStudentStartReminder({
      studentId: join.studentId,
      quizSetId: String(set._id),
      title: set.title,
      startAt,
      timezone: set.timezone,
      scheduleVersion: set.scheduleVersion ?? 1,
      joinId: String(join._id),
    });
    if (created) notified += 1;
    else skipped += 1;
  }

  return { notified, skipped };
}

/**
 * Fallback sweeper: find published upcoming sets whose reminder window is open
 * and notify any joiners still missing a reminder.
 */
export async function reconcileQuizStartReminders(
  now: Date = new Date()
): Promise<{ setsProcessed: number; notified: number }> {
  const windowEnd = now;
  const windowStart = new Date(now.getTime());
  // Sets that start within the next 5 minutes (reminder window already open).
  const soonestStart = new Date(now.getTime() + QUIZ_START_REMINDER_LEAD_MS);

  const sets = await QuizSet.find({
    status: QuizSetStatus.PUBLISHED,
    startAt: { $gt: windowEnd, $lte: soonestStart },
  })
    .select('_id')
    .limit(50)
    .lean();

  let notified = 0;
  for (const set of sets) {
    const result = await processQuizSetStartReminder(String(set._id), now);
    notified += result.notified;
  }

  return { setsProcessed: sets.length, notified };
}

/** True when the student should get an immediate reminder on join. */
export function isInsideStartReminderWindow(startAt: Date, now: Date = new Date()) {
  const openAt = startAt.getTime() - QUIZ_START_REMINDER_LEAD_MS;
  const t = now.getTime();
  return t >= openAt && t < startAt.getTime();
}
