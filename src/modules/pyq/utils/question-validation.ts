import {
  OBJECTIVE_QUESTION_TYPES,
  QUESTION_TYPES,
  QuestionSourceType,
  QuestionType,
  SolutionVerificationStatus,
} from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { PyqChapter } from '../models/chapter.model';
import { PyqTopic } from '../models/topic.model';
import { QuestionSolution } from '../models/question-solution.model';
import type { IQuestion } from '../models/question.model';
import { parseAnswerConfiguration } from '../validators/answer-schemas';

const CHOICE_TYPES = new Set<string>([
  QuestionType.SINGLE_CHOICE,
  QuestionType.MULTIPLE_CHOICE,
  QuestionType.ASSERTION_REASON,
]);

const MIN_OPTIONS = 2;

/**
 * Validates a question is ready for approve/publish.
 * Throws ApiError.badRequest with field-level errors when invalid.
 */
export async function assertQuestionReadyForApproval(question: IQuestion & { _id: { toString(): string } }) {
  const errors: Array<{ field?: string; message: string }> = [];

  if (!question.content?.text?.trim()) {
    errors.push({ field: 'content.text', message: 'Question content is required' });
  }

  if (!(QUESTION_TYPES as readonly string[]).includes(question.questionType)) {
    errors.push({ field: 'questionType', message: 'Invalid question type' });
  }

  if (typeof question.marks !== 'number' || question.marks < 0) {
    errors.push({ field: 'marks', message: 'Marks must be a non-negative number' });
  }

  if (CHOICE_TYPES.has(question.questionType)) {
    if (!question.options || question.options.length < MIN_OPTIONS) {
      errors.push({
        field: 'options',
        message: `At least ${MIN_OPTIONS} options are required for ${question.questionType}`,
      });
    }
  }

  if (question.source?.type === QuestionSourceType.OFFICIAL_PYQ && !question.source.official) {
    errors.push({
      field: 'source.official',
      message: 'Official PYQ requires provenance metadata',
    });
  }

  if (question.source?.type === QuestionSourceType.AI_GENERATED && question.source.official) {
    errors.push({
      field: 'source',
      message: 'AI-generated questions cannot be labelled as official PYQ',
    });
  }

  if (question.chapterId) {
    if (!isValidObjectId(question.chapterId.toString())) {
      errors.push({ field: 'chapterId', message: 'Invalid chapterId' });
    } else {
      const chapter = await PyqChapter.findById(question.chapterId).lean();
      if (!chapter) {
        errors.push({ field: 'chapterId', message: 'Chapter not found' });
      } else if (
        question.examId &&
        chapter.examId.toString() !== question.examId.toString()
      ) {
        errors.push({ field: 'chapterId', message: 'Chapter does not belong to the question exam' });
      } else if (chapter.subjectId.toString() !== question.subjectId.toString()) {
        errors.push({
          field: 'chapterId',
          message: 'Chapter does not belong to the question subject',
        });
      }
    }
  }

  if (question.topicIds?.length) {
    for (const topicId of question.topicIds) {
      const topic = await PyqTopic.findById(topicId).lean();
      if (!topic) {
        errors.push({ field: 'topicIds', message: `Topic not found: ${topicId}` });
        continue;
      }
      if (topic.subjectId.toString() !== question.subjectId.toString()) {
        errors.push({
          field: 'topicIds',
          message: `Topic ${topicId} does not belong to the question subject`,
        });
      }
      if (question.chapterId && topic.chapterId.toString() !== question.chapterId.toString()) {
        errors.push({
          field: 'topicIds',
          message: `Topic ${topicId} does not belong to the question chapter`,
        });
      }
    }
  }

  const answerRaw = question.answerConfiguration;
  if (OBJECTIVE_QUESTION_TYPES.includes(question.questionType as never)) {
    if (!answerRaw) {
      errors.push({
        field: 'answerConfiguration',
        message: 'Answer configuration is required for objective questions',
      });
    } else {
      try {
        const parsed = parseAnswerConfiguration(question.questionType, answerRaw);
        if (CHOICE_TYPES.has(question.questionType)) {
          const optionIds = new Set((question.options ?? []).map((o) => o.id));
          const correctIds =
            'correctOptionIds' in parsed ? (parsed.correctOptionIds as string[]) : [];
          for (const id of correctIds) {
            if (!optionIds.has(id)) {
              errors.push({
                field: 'answerConfiguration.correctOptionIds',
                message: `Correct option id "${id}" is not in options`,
              });
            }
          }
        }
      } catch (err) {
        errors.push({
          field: 'answerConfiguration',
          message: err instanceof Error ? err.message : 'Invalid answer configuration',
        });
      }
    }
  }

  const solution = await QuestionSolution.findOne({
    questionId: question._id as never,
    questionVersion: question.currentVersion ?? 1,
  } as never)
    .select('+correctAnswer')
    .lean();

  if (OBJECTIVE_QUESTION_TYPES.includes(question.questionType as never) && !solution) {
    errors.push({
      field: 'solution',
      message: 'A solution with correct answer is required before approval',
    });
  }

  if (
    solution &&
    solution.source === 'AI_GENERATED' &&
    solution.verificationStatus === SolutionVerificationStatus.VERIFIED &&
    !solution.verifiedBy
  ) {
    errors.push({
      field: 'solution',
      message: 'AI-generated solutions cannot be treated as verified without a reviewer',
    });
  }

  if (errors.length) {
    throw ApiError.badRequest('Question is not ready for approval', errors);
  }
}
