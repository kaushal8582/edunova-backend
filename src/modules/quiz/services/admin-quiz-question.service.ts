import { randomUUID } from 'node:crypto';
import { Types } from 'mongoose';
import { QuizQuestionType } from '../../../constants/quiz.constants';
import { ApiError } from '../../../utils/ApiError';
import {
  QuizQuestion,
  type IQuizImageAsset,
  type IQuizOption,
} from '../models/quiz-question.model';
import { QuizSet } from '../models/quiz-set.model';
import {
  safeDeleteQuizImageIfUnreferenced,
  uploadQuizImage,
  type UploadedImageFile,
} from '../utils/image-upload';
import { serializeQuestionForAdmin } from '../utils/quiz-helpers';
import { recalculateQuizSetTotals } from './admin-quiz-set.service';

interface RawOptionInput {
  optionId?: string;
  text: { en?: string; hi?: string };
  order?: number;
}

function validateQuestionBilingual(
  text: { en?: string; hi?: string },
  hasImage: boolean,
  requireBoth: boolean
) {
  const en = (text?.en ?? '').trim();
  const hi = (text?.hi ?? '').trim();
  if (requireBoth && (!en || !hi)) {
    throw ApiError.badRequest('Both English and Hindi question text are required for this set');
  }
  if (!en && !hi && !hasImage) {
    throw ApiError.badRequest('Question must have English text, Hindi text, or an image');
  }
}

function normalizeOptionsAndCorrect(params: {
  rawOptions: RawOptionInput[];
  existingOptions?: IQuizOption[];
  correctOptionId?: string;
  correctOptionIndex?: number;
  requireBoth: boolean;
}): {
  options: IQuizOption[];
  correctOptionId: string;
  removedImageKeys: string[];
} {
  if (!params.rawOptions || params.rawOptions.length < 2) {
    throw ApiError.badRequest('At least two options are required');
  }

  const existingMap = new Map(
    (params.existingOptions ?? []).map((o) => [o.optionId, o])
  );

  const usedIds = new Set<string>();
  const options: IQuizOption[] = params.rawOptions.map((raw, idx) => {
    const id =
      raw.optionId && raw.optionId.trim() && !usedIds.has(raw.optionId.trim())
        ? raw.optionId.trim()
        : randomUUID();
    usedIds.add(id);

    const existing = existingMap.get(id);
    const en = (raw.text?.en ?? '').trim();
    const hi = (raw.text?.hi ?? '').trim();
    const hasImg = Boolean(existing?.image?.storageKey);

    if (params.requireBoth && !hasImg && (!en || !hi)) {
      throw ApiError.badRequest(
        `Option #${idx + 1} must have both English and Hindi text`
      );
    }
    if (!en && !hi && !hasImg) {
      throw ApiError.badRequest(`Option #${idx + 1} must have text or an image`);
    }

    return {
      optionId: id,
      text: { en, hi },
      image: existing?.image ?? null,
      order: raw.order ?? idx + 1,
    };
  });

  let resolvedCorrectId = params.correctOptionId?.trim();
  if (
    !resolvedCorrectId &&
    typeof params.correctOptionIndex === 'number' &&
    options[params.correctOptionIndex]
  ) {
    resolvedCorrectId = options[params.correctOptionIndex].optionId;
  }

  if (!resolvedCorrectId || !options.some((o) => o.optionId === resolvedCorrectId)) {
    throw ApiError.badRequest('correctOptionId must match one of the provided options');
  }

  const removedImageKeys: string[] = [];
  for (const oldOpt of params.existingOptions ?? []) {
    if (!usedIds.has(oldOpt.optionId) && oldOpt.image?.storageKey) {
      removedImageKeys.push(oldOpt.image.storageKey);
    }
  }

  return { options, correctOptionId: resolvedCorrectId, removedImageKeys };
}

export async function listAdminQuizQuestions(quizSetId: string) {
  const exists = await QuizSet.exists({ _id: quizSetId });
  if (!exists) throw ApiError.notFound('Quiz set not found');

  const docs = await QuizQuestion.find({ quizSetId }).sort({ order: 1 }).lean();
  const items = await Promise.all(docs.map(serializeQuestionForAdmin));
  return { items, total: items.length };
}

export async function createAdminQuizQuestion(
  quizSetId: string,
  input: {
    questionType?: string;
    questionText: { en: string; hi: string };
    options: RawOptionInput[];
    correctOptionId?: string;
    correctOptionIndex?: number;
    explanation?: { en: string; hi: string };
    marks?: number;
    negativeMarks?: number | null;
    order?: number;
    isActive?: boolean;
  },
  userId: string
) {
  const set = await QuizSet.findById(quizSetId).lean();
  if (!set) throw ApiError.notFound('Quiz set not found');

  validateQuestionBilingual(input.questionText, false, Boolean(set.requireBothLanguages));

  const { options, correctOptionId } = normalizeOptionsAndCorrect({
    rawOptions: input.options,
    correctOptionId: input.correctOptionId,
    correctOptionIndex: input.correctOptionIndex,
    requireBoth: Boolean(set.requireBothLanguages),
  });

  let order = input.order;
  if (!order) {
    const last = await QuizQuestion.findOne({ quizSetId })
      .sort({ order: -1 })
      .select('order')
      .lean();
    order = (last?.order ?? 0) + 1;
  }

  const created = await QuizQuestion.create({
    quizSetId: new Types.ObjectId(quizSetId),
    questionType: (input.questionType as QuizQuestionType) ?? QuizQuestionType.MCQ_SINGLE,
    questionText: {
      en: (input.questionText.en || '').trim(),
      hi: (input.questionText.hi || '').trim(),
    },
    options,
    correctOptionId,
    explanation: {
      en: (input.explanation?.en || '').trim(),
      hi: (input.explanation?.hi || '').trim(),
    },
    marks: typeof input.marks === 'number' ? input.marks : set.positiveMarks,
    negativeMarks: input.negativeMarks ?? null,
    order,
    isActive: input.isActive !== false,
    createdBy: new Types.ObjectId(userId),
    updatedBy: new Types.ObjectId(userId),
  } as never);

  await recalculateQuizSetTotals(quizSetId);
  return serializeQuestionForAdmin(created);
}

export async function updateAdminQuizQuestion(
  quizSetId: string,
  questionId: string,
  input: {
    questionType?: string;
    questionText?: { en: string; hi: string };
    options?: RawOptionInput[];
    correctOptionId?: string;
    correctOptionIndex?: number;
    explanation?: { en: string; hi: string };
    marks?: number;
    negativeMarks?: number | null;
    order?: number;
    isActive?: boolean;
  },
  userId: string
) {
  const [set, question] = await Promise.all([
    QuizSet.findById(quizSetId).lean(),
    QuizQuestion.findOne({ _id: questionId, quizSetId }),
  ]);
  if (!set) throw ApiError.notFound('Quiz set not found');
  if (!question) throw ApiError.notFound('Question not found');

  if (input.questionText !== undefined) {
    validateQuestionBilingual(
      input.questionText,
      Boolean(question.questionImage?.storageKey),
      Boolean(set.requireBothLanguages)
    );
    question.questionText = {
      en: (input.questionText.en || '').trim(),
      hi: (input.questionText.hi || '').trim(),
    };
  }

  let removedOptionImageKeys: string[] = [];
  if (input.options !== undefined) {
    const normalized = normalizeOptionsAndCorrect({
      rawOptions: input.options,
      existingOptions: question.options,
      correctOptionId: input.correctOptionId ?? question.correctOptionId,
      correctOptionIndex: input.correctOptionIndex,
      requireBoth: Boolean(set.requireBothLanguages),
    });
    question.options = normalized.options;
    question.correctOptionId = normalized.correctOptionId;
    removedOptionImageKeys = normalized.removedImageKeys;
  } else if (input.correctOptionId !== undefined) {
    if (!question.options.some((o) => o.optionId === input.correctOptionId)) {
      throw ApiError.badRequest('correctOptionId must match an existing option');
    }
    question.correctOptionId = input.correctOptionId;
  }

  if (input.explanation !== undefined) {
    question.explanation = {
      en: (input.explanation.en || '').trim(),
      hi: (input.explanation.hi || '').trim(),
    };
  }
  if (input.marks !== undefined) question.marks = input.marks;
  if (input.negativeMarks !== undefined) question.negativeMarks = input.negativeMarks;
  if (input.order !== undefined) question.order = input.order;
  if (input.isActive !== undefined) question.isActive = input.isActive;
  question.updatedBy = new Types.ObjectId(userId);

  await question.save();
  await recalculateQuizSetTotals(quizSetId);

  for (const key of removedOptionImageKeys) {
    await safeDeleteQuizImageIfUnreferenced(key);
  }

  return serializeQuestionForAdmin(question);
}

export async function duplicateAdminQuizQuestion(
  quizSetId: string,
  questionId: string,
  userId: string
) {
  const source = await QuizQuestion.findOne({ _id: questionId, quizSetId }).lean();
  if (!source) throw ApiError.notFound('Question not found');

  const last = await QuizQuestion.findOne({ quizSetId })
    .sort({ order: -1 })
    .select('order')
    .lean();
  const nextOrder = (last?.order ?? 0) + 1;

  let newCorrectId = '';
  const clonedOptions: IQuizOption[] = source.options.map((opt) => {
    const freshId = randomUUID();
    if (opt.optionId === source.correctOptionId) {
      newCorrectId = freshId;
    }
    return {
      optionId: freshId,
      text: { en: opt.text?.en ?? '', hi: opt.text?.hi ?? '' },
      image: opt.image ? { ...opt.image } : null,
      order: opt.order,
    };
  });

  const cloned = await QuizQuestion.create({
    quizSetId: source.quizSetId,
    questionType: source.questionType,
    questionText: { en: source.questionText?.en ?? '', hi: source.questionText?.hi ?? '' },
    questionImage: source.questionImage ? { ...source.questionImage } : null,
    options: clonedOptions,
    correctOptionId: newCorrectId || clonedOptions[0].optionId,
    explanation: { en: source.explanation?.en ?? '', hi: source.explanation?.hi ?? '' },
    explanationImage: source.explanationImage ? { ...source.explanationImage } : null,
    marks: source.marks,
    negativeMarks: source.negativeMarks ?? null,
    order: nextOrder,
    isActive: source.isActive,
    createdBy: new Types.ObjectId(userId),
    updatedBy: new Types.ObjectId(userId),
  } as never);

  await recalculateQuizSetTotals(quizSetId);
  return serializeQuestionForAdmin(cloned);
}

export async function reorderAdminQuizQuestions(
  quizSetId: string,
  orderedQuestionIds: string[],
  userId: string
) {
  const existing = await QuizQuestion.find({ quizSetId }).select('_id').lean();
  const existingSet = new Set(existing.map((q) => String(q._id)));

  for (const id of orderedQuestionIds) {
    if (!existingSet.has(id)) {
      throw ApiError.badRequest(`Question ${id} does not belong to this quiz set`);
    }
  }

  const bulkOps = orderedQuestionIds.map((id, idx) => ({
    updateOne: {
      filter: { _id: new Types.ObjectId(id), quizSetId: new Types.ObjectId(quizSetId) },
      update: { $set: { order: idx + 1, updatedBy: new Types.ObjectId(userId) } },
    },
  }));
  if (bulkOps.length > 0) {
    await QuizQuestion.bulkWrite(bulkOps);
  }

  return listAdminQuizQuestions(quizSetId);
}

export async function deleteAdminQuizQuestion(quizSetId: string, questionId: string) {
  const question = await QuizQuestion.findOne({ _id: questionId, quizSetId }).lean();
  if (!question) throw ApiError.notFound('Question not found');

  const keysToClean: string[] = [];
  if (question.questionImage?.storageKey) keysToClean.push(question.questionImage.storageKey);
  if (question.explanationImage?.storageKey) keysToClean.push(question.explanationImage.storageKey);
  for (const opt of question.options || []) {
    if (opt.image?.storageKey) keysToClean.push(opt.image.storageKey);
  }

  await QuizQuestion.deleteOne({ _id: questionId, quizSetId });

  // Renumber remaining questions sequentially.
  const remaining = await QuizQuestion.find({ quizSetId }).sort({ order: 1 }).select('_id').lean();
  if (remaining.length > 0) {
    await QuizQuestion.bulkWrite(
      remaining.map((q, idx) => ({
        updateOne: {
          filter: { _id: q._id },
          update: { $set: { order: idx + 1 } },
        },
      }))
    );
  }

  await recalculateQuizSetTotals(quizSetId);

  for (const key of keysToClean) {
    await safeDeleteQuizImageIfUnreferenced(key);
  }

  return { deleted: true, id: questionId };
}

export async function uploadQuestionImageAsset(params: {
  quizSetId: string;
  questionId: string;
  target: 'question' | 'explanation';
  file: UploadedImageFile;
  userId: string;
}) {
  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: params.quizSetId,
  });
  if (!question) throw ApiError.notFound('Question not found');

  const uploaded = await uploadQuizImage({
    quizSetId: params.quizSetId,
    scope: params.target === 'question' ? 'questions' : 'explanations',
    file: params.file,
  });

  const previousKey =
    params.target === 'question'
      ? question.questionImage?.storageKey
      : question.explanationImage?.storageKey;

  try {
    if (params.target === 'question') {
      question.questionImage = uploaded;
    } else {
      question.explanationImage = uploaded;
    }
    question.updatedBy = new Types.ObjectId(params.userId);
    await question.save();
  } catch (err) {
    // Rollback uploaded file if DB save fails.
    await safeDeleteQuizImageIfUnreferenced(uploaded.storageKey);
    throw err;
  }

  if (previousKey && previousKey !== uploaded.storageKey) {
    await safeDeleteQuizImageIfUnreferenced(previousKey);
  }

  return serializeQuestionForAdmin(question);
}

export async function removeQuestionImageAsset(params: {
  quizSetId: string;
  questionId: string;
  target: 'question' | 'explanation';
  userId: string;
}) {
  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: params.quizSetId,
  });
  if (!question) throw ApiError.notFound('Question not found');

  const previousKey =
    params.target === 'question'
      ? question.questionImage?.storageKey
      : question.explanationImage?.storageKey;

  if (params.target === 'question') {
    question.questionImage = null;
  } else {
    question.explanationImage = null;
  }
  question.updatedBy = new Types.ObjectId(params.userId);
  await question.save();

  if (previousKey) {
    await safeDeleteQuizImageIfUnreferenced(previousKey);
  }

  return serializeQuestionForAdmin(question);
}

export async function uploadOptionImageAsset(params: {
  quizSetId: string;
  questionId: string;
  optionId: string;
  file: UploadedImageFile;
  userId: string;
}) {
  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: params.quizSetId,
  });
  if (!question) throw ApiError.notFound('Question not found');

  const option = question.options.find((o) => o.optionId === params.optionId);
  if (!option) throw ApiError.notFound('Option not found on this question');

  const uploaded: IQuizImageAsset = await uploadQuizImage({
    quizSetId: params.quizSetId,
    scope: 'options',
    file: params.file,
  });

  const previousKey = option.image?.storageKey;

  try {
    option.image = uploaded;
    question.markModified('options');
    question.updatedBy = new Types.ObjectId(params.userId);
    await question.save();
  } catch (err) {
    await safeDeleteQuizImageIfUnreferenced(uploaded.storageKey);
    throw err;
  }

  if (previousKey && previousKey !== uploaded.storageKey) {
    await safeDeleteQuizImageIfUnreferenced(previousKey);
  }

  return serializeQuestionForAdmin(question);
}

export async function removeOptionImageAsset(params: {
  quizSetId: string;
  questionId: string;
  optionId: string;
  userId: string;
}) {
  const question = await QuizQuestion.findOne({
    _id: params.questionId,
    quizSetId: params.quizSetId,
  });
  if (!question) throw ApiError.notFound('Question not found');

  const option = question.options.find((o) => o.optionId === params.optionId);
  if (!option) throw ApiError.notFound('Option not found on this question');

  const previousKey = option.image?.storageKey;
  option.image = null;
  question.markModified('options');
  question.updatedBy = new Types.ObjectId(params.userId);
  await question.save();

  if (previousKey) {
    await safeDeleteQuizImageIfUnreferenced(previousKey);
  }

  return serializeQuestionForAdmin(question);
}
