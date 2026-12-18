import { z } from 'zod';
import { QuestionType } from '../../../constants/pyq.constants';

const optionId = z.string().trim().min(1).max(64);

/** Discriminated answer configurations by question type. */
export const singleChoiceAnswerSchema = z
  .object({
    type: z.literal(QuestionType.SINGLE_CHOICE),
    correctOptionIds: z.array(optionId).length(1),
  })
  .strict();

export const multipleChoiceAnswerSchema = z
  .object({
    type: z.literal(QuestionType.MULTIPLE_CHOICE),
    correctOptionIds: z.array(optionId).min(1).max(20),
  })
  .strict();

export const numericalAnswerSchema = z
  .object({
    type: z.literal(QuestionType.NUMERICAL),
    value: z.number(),
    tolerance: z.number().min(0).default(0),
    unit: z.string().trim().max(64).optional(),
  })
  .strict();

export const integerAnswerSchema = z
  .object({
    type: z.literal(QuestionType.INTEGER),
    value: z.number().int(),
  })
  .strict();

export const trueFalseAnswerSchema = z
  .object({
    type: z.literal(QuestionType.TRUE_FALSE),
    value: z.boolean(),
  })
  .strict();

export const fillBlankAnswerSchema = z
  .object({
    type: z.literal(QuestionType.FILL_BLANK),
    acceptedAnswers: z.array(z.string().trim().min(1).max(500)).min(1).max(50),
    caseSensitive: z.boolean().default(false),
  })
  .strict();

export const matchAnswerSchema = z
  .object({
    type: z.literal(QuestionType.MATCH),
    pairs: z
      .array(
        z
          .object({
            leftId: optionId,
            rightId: optionId,
          })
          .strict()
      )
      .min(1)
      .max(50),
  })
  .strict();

export const assertionReasonAnswerSchema = z
  .object({
    type: z.literal(QuestionType.ASSERTION_REASON),
    correctOptionIds: z.array(optionId).length(1),
  })
  .strict();

export const subjectiveAnswerSchema = z
  .object({
    type: z.enum([
      QuestionType.SHORT_ANSWER,
      QuestionType.LONG_ANSWER,
      QuestionType.PASSAGE_BASED,
      QuestionType.DIAGRAM_BASED,
    ]),
    modelAnswer: z.string().trim().max(50_000).optional(),
    rubric: z
      .array(
        z
          .object({
            criterion: z.string().trim().min(1).max(500),
            maxMarks: z.number().min(0),
          })
          .strict()
      )
      .max(50)
      .optional(),
  })
  .strict();

export const answerConfigurationSchema = z.discriminatedUnion('type', [
  singleChoiceAnswerSchema,
  multipleChoiceAnswerSchema,
  numericalAnswerSchema,
  integerAnswerSchema,
  trueFalseAnswerSchema,
  fillBlankAnswerSchema,
  matchAnswerSchema,
  assertionReasonAnswerSchema,
  subjectiveAnswerSchema,
]);

export type AnswerConfiguration = z.infer<typeof answerConfigurationSchema>;

export const correctAnswerSchema = answerConfigurationSchema;

export function parseAnswerConfiguration(
  questionType: string,
  raw: unknown
): AnswerConfiguration {
  const withType =
    raw && typeof raw === 'object' && !Array.isArray(raw) && !('type' in (raw as object))
      ? { ...(raw as object), type: questionType }
      : raw;

  const parsed = answerConfigurationSchema.safeParse(withType);
  if (!parsed.success) {
    const message = parsed.error.issues.map((i) => i.message).join('; ') || 'Invalid answer';
    throw new Error(message);
  }
  if (parsed.data.type !== questionType && !isSubjectiveFamily(questionType, parsed.data.type)) {
    throw new Error(`Answer type ${parsed.data.type} does not match question type ${questionType}`);
  }
  return parsed.data;
}

function isSubjectiveFamily(questionType: string, answerType: string): boolean {
  const subjective = new Set([
    QuestionType.SHORT_ANSWER,
    QuestionType.LONG_ANSWER,
    QuestionType.PASSAGE_BASED,
    QuestionType.DIAGRAM_BASED,
  ]);
  return subjective.has(questionType as never) && subjective.has(answerType as never);
}
