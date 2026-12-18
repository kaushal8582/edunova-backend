import type { Types } from 'mongoose';
import { ApiError } from '../../../utils/ApiError';
import { isValidObjectId } from '../../../utils/mongo';
import { AcademicLevel } from '../models/academic-level.model';
import { Exam } from '../models/exam.model';
import { PyqChapter } from '../models/chapter.model';
import { PyqSubject } from '../models/subject.model';
import { PyqTopic } from '../models/topic.model';
import { Syllabus } from '../models/syllabus.model';

export async function requireExam(examId: string) {
  if (!isValidObjectId(examId)) throw ApiError.badRequest('Invalid examId');
  const exam = await Exam.findById(examId).lean();
  if (!exam) throw ApiError.notFound('Exam not found');
  return exam;
}

export async function requireSubject(subjectId: string, expectedExamId?: string) {
  if (!isValidObjectId(subjectId)) throw ApiError.badRequest('Invalid subjectId');
  const subject = await PyqSubject.findById(subjectId).lean();
  if (!subject) throw ApiError.notFound('Subject not found');
  if (expectedExamId && subject.examId?.toString() !== expectedExamId) {
    throw ApiError.badRequest('Subject does not belong to the given exam');
  }
  return subject;
}

export async function requireAcademicLevel(levelId: string, expectedExamId?: string) {
  if (!isValidObjectId(levelId)) throw ApiError.badRequest('Invalid academicLevelId');
  const level = await AcademicLevel.findById(levelId).lean();
  if (!level) throw ApiError.notFound('Academic level not found');
  if (expectedExamId && level.examId?.toString() !== expectedExamId) {
    throw ApiError.badRequest('Academic level does not belong to the given exam');
  }
  return level;
}

export async function requireSyllabus(syllabusId: string, expectedExamId?: string) {
  if (!isValidObjectId(syllabusId)) throw ApiError.badRequest('Invalid syllabusId');
  const syllabus = await Syllabus.findById(syllabusId).lean();
  if (!syllabus) throw ApiError.notFound('Syllabus not found');
  if (expectedExamId && syllabus.examId.toString() !== expectedExamId) {
    throw ApiError.badRequest('Syllabus does not belong to the given exam');
  }
  return syllabus;
}

export async function requireChapter(chapterId: string) {
  if (!isValidObjectId(chapterId)) throw ApiError.badRequest('Invalid chapterId');
  const chapter = await PyqChapter.findById(chapterId).lean();
  if (!chapter) throw ApiError.notFound('Chapter not found');
  return chapter;
}

export async function requireTopic(topicId: string) {
  if (!isValidObjectId(topicId)) throw ApiError.badRequest('Invalid topicId');
  const topic = await PyqTopic.findById(topicId).lean();
  if (!topic) throw ApiError.notFound('Topic not found');
  return topic;
}

/**
 * Ensures subject + optional level + syllabus all share the same examId.
 */
export async function assertSameExamContext(params: {
  examId: string;
  subjectId: string;
  academicLevelId?: string | null;
  syllabusId?: string;
}) {
  await requireExam(params.examId);
  await requireSubject(params.subjectId, params.examId);
  if (params.academicLevelId) {
    await requireAcademicLevel(params.academicLevelId, params.examId);
  }
  if (params.syllabusId) {
    const syllabus = await requireSyllabus(params.syllabusId, params.examId);
    if (syllabus.subjectId.toString() !== params.subjectId) {
      throw ApiError.badRequest('Syllabus does not belong to the given subject');
    }
  }
}

export async function wouldCreateChapterCycle(
  chapterId: string,
  newParentId: string | null | undefined
): Promise<boolean> {
  if (!newParentId) return false;
  if (newParentId === chapterId) return true;
  let current: string | undefined = newParentId;
  const visited = new Set<string>();
  while (current) {
    if (visited.has(current) || current === chapterId) return true;
    visited.add(current);
    const parent: { parentChapterId?: { toString(): string } } | null = await PyqChapter.findById(
      current
    )
      .select('parentChapterId')
      .lean();
    current = parent?.parentChapterId?.toString();
  }
  return false;
}

export async function wouldCreateTopicCycle(
  topicId: string,
  newParentId: string | null | undefined
): Promise<boolean> {
  if (!newParentId) return false;
  if (newParentId === topicId) return true;
  let current: string | undefined = newParentId;
  const visited = new Set<string>();
  while (current) {
    if (visited.has(current) || current === topicId) return true;
    visited.add(current);
    const parent: { parentTopicId?: { toString(): string } } | null = await PyqTopic.findById(
      current
    )
      .select('parentTopicId')
      .lean();
    current = parent?.parentTopicId?.toString();
  }
  return false;
}

export function idStr(id: Types.ObjectId | string | undefined | null): string | null {
  if (!id) return null;
  return typeof id === 'string' ? id : id.toString();
}
