import {
  AcademicEntityStatus,
  ExamStatus,
  QuestionPaperStatus,
  QuestionStatus,
  SyllabusStatus,
} from '../../../constants/pyq.constants';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { AcademicLevel } from '../models/academic-level.model';
import { Exam } from '../models/exam.model';
import { PyqChapter } from '../models/chapter.model';
import { PyqSubject } from '../models/subject.model';
import { PyqTopic } from '../models/topic.model';
import { Question } from '../models/question.model';
import { QuestionPaper } from '../models/question-paper.model';
import { QuestionSection } from '../models/question-section.model';
import { Syllabus } from '../models/syllabus.model';
import {
  serializeAcademicLevel,
  serializeChapter,
  serializeExam,
  serializePaperViewer,
  serializeQuestionViewer,
  serializeSection,
  serializeSubject,
  serializeSyllabus,
  serializeTopic,
} from '../utils/serializers';
import type {
  ViewerAcademicLevelsQuery,
  ViewerChaptersQuery,
  ViewerExamsQuery,
  ViewerPapersQuery,
  ViewerQuestionsQuery,
  ViewerSubjectsQuery,
  ViewerSyllabiQuery,
  ViewerTopicsQuery,
} from '../validators/viewer-pyq.validators';

export async function listExams(query: ViewerExamsQuery) {
  const filter: Record<string, unknown> = { status: ExamStatus.ACTIVE };
  if (query.category) filter.category = query.category;
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { code: { $regex: query.search, $options: 'i' } },
    ];
  }
  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Exam.find(filter).sort({ name: 1 }).skip(skip).limit(query.limit).lean(),
    Exam.countDocuments(filter),
  ]);
  return {
    items: items.map(serializeExam),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function listAcademicLevels(query: ViewerAcademicLevelsQuery) {
  if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
  const items = await AcademicLevel.find({
    examId: query.examId,
    status: AcademicEntityStatus.ACTIVE,
  })
    .sort({ displayOrder: 1, name: 1 })
    .lean();
  return { items: items.map(serializeAcademicLevel) };
}

export async function listSubjects(query: ViewerSubjectsQuery) {
  if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
  const filter: Record<string, unknown> = {
    examId: query.examId,
    status: AcademicEntityStatus.ACTIVE,
  };
  if (query.search) {
    filter.$or = [
      { name: { $regex: query.search, $options: 'i' } },
      { code: { $regex: query.search, $options: 'i' } },
    ];
  }
  const items = await PyqSubject.find(filter).sort({ displayOrder: 1, name: 1 }).lean();
  return { items: items.map(serializeSubject) };
}

export async function listSyllabi(query: ViewerSyllabiQuery) {
  if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
  const filter: Record<string, unknown> = {
    examId: query.examId,
    status: SyllabusStatus.ACTIVE,
  };
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.academicLevelId) {
    if (!isValidObjectId(query.academicLevelId)) {
      throw ApiError.badRequest('Invalid academicLevelId');
    }
    filter.academicLevelId = query.academicLevelId;
  }
  const items = await Syllabus.find(filter).sort({ version: -1 }).lean();
  return { items: items.map(serializeSyllabus) };
}

export async function listChapters(query: ViewerChaptersQuery) {
  const filter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.syllabusId) {
    if (!isValidObjectId(query.syllabusId)) throw ApiError.badRequest('Invalid syllabusId');
    filter.syllabusId = query.syllabusId;
  }
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (!query.syllabusId && !query.examId && !query.subjectId) {
    throw ApiError.badRequest('Provide syllabusId, examId, or subjectId');
  }
  const items = await PyqChapter.find(filter)
    .sort({ displayOrder: 1, chapterNumber: 1, name: 1 })
    .lean();
  return { items: items.map(serializeChapter) };
}

export async function listTopics(query: ViewerTopicsQuery) {
  const filter: Record<string, unknown> = { status: AcademicEntityStatus.ACTIVE };
  if (query.chapterId) {
    if (!isValidObjectId(query.chapterId)) throw ApiError.badRequest('Invalid chapterId');
    filter.chapterId = query.chapterId;
  }
  if (query.syllabusId) {
    if (!isValidObjectId(query.syllabusId)) throw ApiError.badRequest('Invalid syllabusId');
    filter.syllabusId = query.syllabusId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (!query.chapterId && !query.syllabusId && !query.subjectId && !query.examId) {
    throw ApiError.badRequest('Provide chapterId, syllabusId, subjectId, or examId');
  }
  const items = await PyqTopic.find(filter).sort({ displayOrder: 1, name: 1 }).lean();
  return { items: items.map(serializeTopic) };
}

export async function listPapers(query: ViewerPapersQuery) {
  const filter: Record<string, unknown> = { status: QuestionPaperStatus.PUBLISHED };
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.year != null) filter.year = query.year;
  if (query.search) {
    filter.$or = [
      { title: { $regex: query.search, $options: 'i' } },
      { paperCode: { $regex: query.search, $options: 'i' } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    QuestionPaper.find(filter)
      .sort({ year: -1, publishedAt: -1 })
      .skip(skip)
      .limit(query.limit)
      .lean(),
    QuestionPaper.countDocuments(filter),
  ]);

  return {
    items: items.map(serializePaperViewer),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPaper(paperId: string) {
  if (!isValidObjectId(paperId)) throw ApiError.badRequest('Invalid paper id');
  const paper = await QuestionPaper.findOne({
    _id: paperId,
    status: QuestionPaperStatus.PUBLISHED,
  }).lean();
  if (!paper) throw ApiError.notFound('Question paper not found');

  const sections = await QuestionSection.find({ paperId: paper._id })
    .sort({ displayOrder: 1 })
    .lean();

  // Only published questions in section order
  const allIds = sections.flatMap((s) => (s.questionIds ?? []).map((id) => id.toString()));
  const published = await Question.find({
    _id: { $in: allIds },
    status: QuestionStatus.PUBLISHED,
  })
    .select('_id')
    .lean();
  const publishedSet = new Set(published.map((q) => q._id.toString()));

  return {
    ...serializePaperViewer(paper),
    sections: sections.map((s) => ({
      ...serializeSection(s),
      questionIds: (s.questionIds ?? [])
        .map((id) => id.toString())
        .filter((id) => publishedSet.has(id)),
    })),
  };
}

export async function listQuestions(query: ViewerQuestionsQuery) {
  const filter: Record<string, unknown> = { status: QuestionStatus.PUBLISHED };
  if (query.examId) {
    if (!isValidObjectId(query.examId)) throw ApiError.badRequest('Invalid examId');
    filter.examId = query.examId;
  }
  if (query.subjectId) {
    if (!isValidObjectId(query.subjectId)) throw ApiError.badRequest('Invalid subjectId');
    filter.subjectId = query.subjectId;
  }
  if (query.chapterId) {
    if (!isValidObjectId(query.chapterId)) throw ApiError.badRequest('Invalid chapterId');
    filter.chapterId = query.chapterId;
  }
  if (query.topicId) {
    if (!isValidObjectId(query.topicId)) throw ApiError.badRequest('Invalid topicId');
    filter.topicIds = query.topicId;
  }
  if (query.paperId) {
    if (!isValidObjectId(query.paperId)) throw ApiError.badRequest('Invalid paperId');
    filter.paperId = query.paperId;
  }
  if (query.difficulty) filter.difficulty = query.difficulty;
  if (query.questionType) filter.questionType = query.questionType;
  if (query.sourceType) filter['source.type'] = query.sourceType;
  if (query.year != null) filter['source.official.year'] = query.year;
  if (query.search) {
    filter['content.text'] = { $regex: query.search, $options: 'i' };
  }

  const skip = (query.page - 1) * query.limit;
  const [items, total] = await Promise.all([
    Question.find(filter).sort({ publishedAt: -1 }).skip(skip).limit(query.limit).lean(),
    Question.countDocuments(filter),
  ]);

  return {
    items: items.map(serializeQuestionViewer),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getQuestion(questionId: string) {
  if (!isValidObjectId(questionId)) throw ApiError.badRequest('Invalid question id');
  const question = await Question.findOne({
    _id: questionId,
    status: QuestionStatus.PUBLISHED,
  }).lean();
  if (!question) throw ApiError.notFound('Question not found');

  const serialized = serializeQuestionViewer(question);
  // Hard guarantee: never leak answer keys even if select was wrong
  if ('answerConfiguration' in serialized) {
    delete (serialized as { answerConfiguration?: unknown }).answerConfiguration;
  }
  return serialized;
}
