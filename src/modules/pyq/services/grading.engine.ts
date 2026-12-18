import { QuestionType } from '../../../constants/pyq.constants';
import type { AnswerConfiguration } from '../validators/answer-schemas';

export type StudentAnswer = Record<string, unknown> | null | undefined;

export interface GradeResult {
  isCorrect: boolean | null;
  marksAwarded: number;
  /** Subjective / unscored types awaiting human review. */
  pendingManualReview: boolean;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map(String);
}

function normalizeFill(value: string, caseSensitive: boolean): string {
  const trimmed = value.trim().replace(/\s+/g, ' ');
  return caseSensitive ? trimmed : trimmed.toLowerCase();
}

/**
 * Deterministic server-side grading for objective questions.
 * Never trust client-supplied scores.
 */
export function gradeAnswer(params: {
  questionType: string;
  answerConfiguration?: AnswerConfiguration | Record<string, unknown> | null;
  studentAnswer: StudentAnswer;
  marks: number;
  negativeMarks: number;
}): GradeResult {
  const { questionType, marks, negativeMarks } = params;
  const key = params.answerConfiguration as AnswerConfiguration | null | undefined;
  const answer = params.studentAnswer;

  const unanswered =
    answer == null ||
    (typeof answer === 'object' &&
      Object.keys(answer).filter((k) => answer[k] !== undefined && answer[k] !== null && answer[k] !== '')
        .length === 0);

  if (unanswered) {
    return { isCorrect: null, marksAwarded: 0, pendingManualReview: false };
  }

  if (!key) {
    // Subjective without key — record answer, no auto marks
    if (
      questionType === QuestionType.SHORT_ANSWER ||
      questionType === QuestionType.LONG_ANSWER ||
      questionType === QuestionType.PASSAGE_BASED ||
      questionType === QuestionType.DIAGRAM_BASED
    ) {
      return { isCorrect: null, marksAwarded: 0, pendingManualReview: true };
    }
    return { isCorrect: false, marksAwarded: -Math.abs(negativeMarks) || 0, pendingManualReview: false };
  }

  let correct = false;

  switch (key.type) {
    case QuestionType.SINGLE_CHOICE:
    case QuestionType.ASSERTION_REASON: {
      const selected = asStringArray(answer.selectedOptionIds ?? answer.correctOptionIds);
      correct =
        selected.length === 1 &&
        key.correctOptionIds.length === 1 &&
        selected[0] === key.correctOptionIds[0];
      break;
    }
    case QuestionType.MULTIPLE_CHOICE: {
      const selected = [...asStringArray(answer.selectedOptionIds ?? answer.correctOptionIds)].sort();
      const expected = [...key.correctOptionIds].sort();
      correct =
        selected.length === expected.length && selected.every((id, i) => id === expected[i]);
      break;
    }
    case QuestionType.NUMERICAL: {
      const value = Number(answer.value);
      if (!Number.isFinite(value)) {
        correct = false;
      } else {
        const tol = key.tolerance ?? 0;
        correct = Math.abs(value - key.value) <= tol;
      }
      break;
    }
    case QuestionType.INTEGER: {
      const value = Number(answer.value);
      correct = Number.isInteger(value) && value === key.value;
      break;
    }
    case QuestionType.TRUE_FALSE: {
      correct = Boolean(answer.value) === key.value;
      break;
    }
    case QuestionType.FILL_BLANK: {
      const raw = String(answer.value ?? answer.text ?? '');
      const normalized = normalizeFill(raw, key.caseSensitive);
      correct = key.acceptedAnswers.some(
        (a) => normalizeFill(a, key.caseSensitive) === normalized
      );
      break;
    }
    case QuestionType.MATCH: {
      const pairs = Array.isArray(answer.pairs) ? answer.pairs : [];
      const studentMap = new Map<string, string>();
      for (const p of pairs) {
        if (p && typeof p === 'object' && 'leftId' in p && 'rightId' in p) {
          studentMap.set(String((p as { leftId: unknown }).leftId), String((p as { rightId: unknown }).rightId));
        }
      }
      correct =
        key.pairs.length === studentMap.size &&
        key.pairs.every((p) => studentMap.get(p.leftId) === p.rightId);
      break;
    }
    case QuestionType.SHORT_ANSWER:
    case QuestionType.LONG_ANSWER:
    case QuestionType.PASSAGE_BASED:
    case QuestionType.DIAGRAM_BASED:
      return { isCorrect: null, marksAwarded: 0, pendingManualReview: true };
    default:
      return { isCorrect: false, marksAwarded: 0, pendingManualReview: false };
  }

  if (correct) {
    return { isCorrect: true, marksAwarded: marks, pendingManualReview: false };
  }
  return {
    isCorrect: false,
    marksAwarded: negativeMarks > 0 ? -Math.abs(negativeMarks) : 0,
    pendingManualReview: false,
  };
}
