import type { IExam } from '../models/exam.model';
import type { IAcademicLevel } from '../models/academic-level.model';
import type { IPyqSubject } from '../models/subject.model';
import type { ISyllabus } from '../models/syllabus.model';
import type { IPyqChapter } from '../models/chapter.model';
import type { IPyqTopic } from '../models/topic.model';
import type { IQuestionPaper } from '../models/question-paper.model';
import type { IQuestionSection } from '../models/question-section.model';
import type { IQuestion } from '../models/question.model';
import type { IQuestionSolution } from '../models/question-solution.model';
import type { IQuestionVersion } from '../models/question-version.model';

type WithId<T> = T & { _id: { toString(): string } };

export function serializeExam(exam: WithId<IExam>) {
  return {
    id: exam._id.toString(),
    name: exam.name,
    slug: exam.slug,
    code: exam.code,
    category: exam.category,
    conductingOrganization: exam.conductingOrganization ?? null,
    description: exam.description ?? null,
    logoStorageKey: exam.logoStorageKey ?? null,
    supportedLanguages: exam.supportedLanguages ?? [],
    status: exam.status,
    createdBy: exam.createdBy.toString(),
    updatedBy: exam.updatedBy?.toString() ?? null,
    createdAt: exam.createdAt,
    updatedAt: exam.updatedAt,
  };
}

export function serializeAcademicLevel(level: WithId<IAcademicLevel>) {
  return {
    id: level._id.toString(),
    examId: level.examId?.toString() ?? null,
    educationCategoryId: level.educationCategoryId?.toString() ?? null,
    authorityId: level.authorityId?.toString() ?? null,
    programId: level.programId?.toString() ?? null,
    parentLevelId: level.parentLevelId?.toString() ?? null,
    name: level.name,
    code: level.code,
    levelType: level.levelType,
    displayOrder: level.displayOrder,
    sortOrder: level.sortOrder ?? level.displayOrder,
    status: level.status,
    createdBy: level.createdBy.toString(),
    updatedBy: level.updatedBy?.toString() ?? null,
    createdAt: level.createdAt,
    updatedAt: level.updatedAt,
  };
}

export function serializeSubject(subject: WithId<IPyqSubject>) {
  return {
    id: subject._id.toString(),
    examId: subject.examId?.toString() ?? null,
    educationCategoryId: subject.educationCategoryId?.toString() ?? null,
    authorityId: subject.authorityId?.toString() ?? null,
    programId: subject.programId?.toString() ?? null,
    academicLevelId: subject.academicLevelId?.toString() ?? null,
    stream: subject.stream ?? null,
    name: subject.name,
    slug: subject.slug,
    code: subject.code,
    description: subject.description ?? null,
    languages: subject.languages ?? [],
    displayOrder: subject.displayOrder,
    status: subject.status,
    createdBy: subject.createdBy.toString(),
    updatedBy: subject.updatedBy?.toString() ?? null,
    createdAt: subject.createdAt,
    updatedAt: subject.updatedAt,
  };
}

export function serializeSyllabus(syllabus: WithId<ISyllabus>) {
  return {
    id: syllabus._id.toString(),
    examId: syllabus.examId.toString(),
    academicLevelId: syllabus.academicLevelId?.toString() ?? null,
    subjectId: syllabus.subjectId.toString(),
    name: syllabus.name,
    version: syllabus.version,
    effectiveFrom: syllabus.effectiveFrom ?? null,
    effectiveTo: syllabus.effectiveTo ?? null,
    status: syllabus.status,
    createdBy: syllabus.createdBy.toString(),
    updatedBy: syllabus.updatedBy?.toString() ?? null,
    createdAt: syllabus.createdAt,
    updatedAt: syllabus.updatedAt,
  };
}

export function serializeChapter(chapter: WithId<IPyqChapter>) {
  return {
    id: chapter._id.toString(),
    examId: chapter.examId.toString(),
    syllabusId: chapter.syllabusId.toString(),
    subjectId: chapter.subjectId.toString(),
    name: chapter.name,
    slug: chapter.slug,
    chapterNumber: chapter.chapterNumber ?? null,
    description: chapter.description ?? null,
    parentChapterId: chapter.parentChapterId?.toString() ?? null,
    displayOrder: chapter.displayOrder,
    status: chapter.status,
    createdBy: chapter.createdBy.toString(),
    updatedBy: chapter.updatedBy?.toString() ?? null,
    createdAt: chapter.createdAt,
    updatedAt: chapter.updatedAt,
  };
}

export function serializeTopic(topic: WithId<IPyqTopic>) {
  return {
    id: topic._id.toString(),
    examId: topic.examId.toString(),
    syllabusId: topic.syllabusId.toString(),
    subjectId: topic.subjectId.toString(),
    chapterId: topic.chapterId.toString(),
    parentTopicId: topic.parentTopicId?.toString() ?? null,
    name: topic.name,
    slug: topic.slug,
    description: topic.description ?? null,
    displayOrder: topic.displayOrder,
    status: topic.status,
    createdBy: topic.createdBy.toString(),
    updatedBy: topic.updatedBy?.toString() ?? null,
    createdAt: topic.createdAt,
    updatedAt: topic.updatedAt,
  };
}

export function serializePaper(paper: WithId<IQuestionPaper>) {
  return {
    id: paper._id.toString(),
    examId: paper.examId?.toString() ?? null,
    educationCategoryId: paper.educationCategoryId?.toString() ?? null,
    authorityId: paper.authorityId?.toString() ?? null,
    institutionId: paper.institutionId?.toString() ?? null,
    programId: paper.programId?.toString() ?? null,
    academicLevelId: paper.academicLevelId?.toString() ?? null,
    academicSessionId: paper.academicSessionId?.toString() ?? null,
    syllabusId: paper.syllabusId?.toString() ?? null,
    subjectId: paper.subjectId?.toString() ?? null,
    stream: paper.stream ?? null,
    title: paper.title,
    description: paper.description ?? null,
    paperYear: paper.paperYear ?? paper.year ?? null,
    year: paper.year ?? paper.paperYear ?? null,
    examType: paper.examType ?? null,
    examSession: paper.examSession ?? null,
    examStage: paper.examStage ?? null,
    examDate: paper.examDate ?? null,
    paperCode: paper.paperCode ?? null,
    setCode: paper.setCode ?? null,
    shift: paper.shift ?? null,
    language: paper.language,
    totalMarks: paper.totalMarks ?? null,
    durationMinutes: paper.durationMinutes ?? null,
    instructions: paper.instructions ?? null,
    source: paper.source,
    sourceReference: paper.sourceReference ?? null,
    sourceDocumentStorageKey: paper.sourceDocumentStorageKey ?? null,
    originalFile: paper.originalFile
      ? {
          storageProvider: paper.originalFile.storageProvider,
          originalFileName: paper.originalFile.originalFileName,
          mimeType: paper.originalFile.mimeType,
          fileSize: paper.originalFile.fileSize,
          pageCount: paper.originalFile.pageCount ?? null,
        }
      : null,
    needsAdminReview: Boolean(paper.needsAdminReview),
    sectionIds: (paper.sectionIds ?? []).map((id) => id.toString()),
    questionIds: (paper.questionIds ?? []).map((id) => id.toString()),
    status: paper.status,
    createdBy: paper.createdBy.toString(),
    uploadedBy: paper.uploadedBy?.toString() ?? null,
    updatedBy: paper.updatedBy?.toString() ?? null,
    approvedBy: paper.approvedBy?.toString() ?? null,
    publishedBy: paper.publishedBy?.toString() ?? null,
    publishedAt: paper.publishedAt ?? null,
    createdAt: paper.createdAt,
    updatedAt: paper.updatedAt,
  };
}

export function serializeSection(section: WithId<IQuestionSection>) {
  return {
    id: section._id.toString(),
    paperId: section.paperId.toString(),
    title: section.title,
    sectionCode: section.sectionCode ?? null,
    instructions: section.instructions ?? null,
    displayOrder: section.displayOrder,
    marksPerQuestion: section.marksPerQuestion ?? null,
    negativeMarks: section.negativeMarks ?? null,
    questionIds: (section.questionIds ?? []).map((id) => id.toString()),
    createdAt: section.createdAt,
    updatedAt: section.updatedAt,
  };
}

export function serializeQuestionAdmin(
  question: WithId<IQuestion>,
  options?: { includeAnswerKey?: boolean }
) {
  const base = {
    id: question._id.toString(),
    examId: question.examId?.toString() ?? null,
    academicLevelId: question.academicLevelId?.toString() ?? null,
    syllabusId: question.syllabusId?.toString() ?? null,
    subjectId: question.subjectId.toString(),
    chapterId: question.chapterId?.toString() ?? null,
    topicIds: (question.topicIds ?? []).map((id) => id.toString()),
    paperId: question.paperId?.toString() ?? null,
    sectionId: question.sectionId?.toString() ?? null,
    questionNumber: question.questionNumber ?? null,
    source: question.source,
    questionType: question.questionType,
    content: question.content,
    options: question.options ?? [],
    marks: question.marks,
    negativeMarks: question.negativeMarks,
    difficulty: question.difficulty,
    estimatedTimeSeconds: question.estimatedTimeSeconds ?? null,
    tags: question.tags ?? [],
    cognitiveLevel: question.cognitiveLevel ?? null,
    status: question.status,
    currentVersion: question.currentVersion ?? 1,
    createdBy: question.createdBy.toString(),
    updatedBy: question.updatedBy?.toString() ?? null,
    approvedBy: question.approvedBy?.toString() ?? null,
    publishedAt: question.publishedAt ?? null,
    rejectionReason: question.rejectionReason ?? null,
    createdAt: question.createdAt,
    updatedAt: question.updatedAt,
  };

  if (options?.includeAnswerKey) {
    return {
      ...base,
      answerConfiguration: question.answerConfiguration ?? null,
    };
  }
  return base;
}

/** Student-facing question — never includes answerConfiguration or solutions. */
export function serializeQuestionViewer(question: WithId<IQuestion>) {
  return {
    id: question._id.toString(),
    examId: question.examId?.toString() ?? null,
    academicLevelId: question.academicLevelId?.toString() ?? null,
    syllabusId: question.syllabusId?.toString() ?? null,
    subjectId: question.subjectId.toString(),
    chapterId: question.chapterId?.toString() ?? null,
    topicIds: (question.topicIds ?? []).map((id) => id.toString()),
    paperId: question.paperId?.toString() ?? null,
    sectionId: question.sectionId?.toString() ?? null,
    questionNumber: question.questionNumber ?? null,
    sourceType: question.source?.type ?? null,
    officialYear: question.source?.official?.year ?? null,
    questionType: question.questionType,
    content: question.content,
    options: (question.options ?? []).map((o) => ({
      id: o.id,
      content: o.content,
      displayOrder: o.displayOrder,
    })),
    marks: question.marks,
    negativeMarks: question.negativeMarks,
    difficulty: question.difficulty,
    estimatedTimeSeconds: question.estimatedTimeSeconds ?? null,
    tags: question.tags ?? [],
    cognitiveLevel: question.cognitiveLevel ?? null,
    currentVersion: question.currentVersion ?? 1,
    publishedAt: question.publishedAt ?? null,
  };
}

export function serializePaperViewer(paper: WithId<IQuestionPaper>) {
  return {
    id: paper._id.toString(),
    examId: paper.examId?.toString() ?? null,
    educationCategoryId: paper.educationCategoryId?.toString() ?? null,
    authorityId: paper.authorityId?.toString() ?? null,
    institutionId: paper.institutionId?.toString() ?? null,
    programId: paper.programId?.toString() ?? null,
    academicLevelId: paper.academicLevelId?.toString() ?? null,
    academicSessionId: paper.academicSessionId?.toString() ?? null,
    syllabusId: paper.syllabusId?.toString() ?? null,
    subjectId: paper.subjectId?.toString() ?? null,
    stream: paper.stream ?? null,
    title: paper.title,
    description: paper.description ?? null,
    paperYear: paper.paperYear ?? paper.year ?? null,
    year: paper.year ?? paper.paperYear ?? null,
    examType: paper.examType ?? null,
    examSession: paper.examSession ?? null,
    examStage: paper.examStage ?? null,
    examDate: paper.examDate ?? null,
    paperCode: paper.paperCode ?? null,
    setCode: paper.setCode ?? null,
    shift: paper.shift ?? null,
    language: paper.language,
    totalMarks: paper.totalMarks ?? null,
    durationMinutes: paper.durationMinutes ?? null,
    instructions: paper.instructions ?? null,
    source: paper.source,
    originalFile: paper.originalFile
      ? {
          originalFileName: paper.originalFile.originalFileName,
          mimeType: paper.originalFile.mimeType,
          fileSize: paper.originalFile.fileSize,
          pageCount: paper.originalFile.pageCount ?? null,
        }
      : null,
    publishedAt: paper.publishedAt ?? null,
  };
}

export function serializeSolutionAdmin(
  solution: WithId<IQuestionSolution> & { correctAnswer?: unknown }
) {
  return {
    id: solution._id.toString(),
    questionId: solution.questionId.toString(),
    questionVersion: solution.questionVersion,
    correctAnswer: solution.correctAnswer ?? null,
    explanation: solution.explanation ?? null,
    summary: solution.summary ?? null,
    steps: solution.steps ?? [],
    alternativeMethods: solution.alternativeMethods ?? [],
    hints: solution.hints ?? [],
    verifiedBy: solution.verifiedBy?.toString() ?? null,
    verificationStatus: solution.verificationStatus,
    source: solution.source,
    createdBy: solution.createdBy.toString(),
    updatedBy: solution.updatedBy?.toString() ?? null,
    createdAt: solution.createdAt,
    updatedAt: solution.updatedAt,
  };
}

export function serializeQuestionVersion(
  version: WithId<IQuestionVersion>,
  options?: { includeAnswerKey?: boolean }
) {
  const base = {
    id: version._id.toString(),
    questionId: version.questionId.toString(),
    version: version.version,
    examId: version.examId?.toString() ?? null,
    subjectId: version.subjectId.toString(),
    chapterId: version.chapterId?.toString() ?? null,
    topicIds: (version.topicIds ?? []).map((id) => id.toString()),
    paperId: version.paperId?.toString() ?? null,
    sectionId: version.sectionId?.toString() ?? null,
    questionNumber: version.questionNumber ?? null,
    source: version.source,
    questionType: version.questionType,
    content: version.content,
    options: version.options ?? [],
    marks: version.marks,
    negativeMarks: version.negativeMarks,
    difficulty: version.difficulty,
    statusAtVersion: version.statusAtVersion,
    solutionId: version.solutionId?.toString() ?? null,
    changeReason: version.changeReason ?? null,
    changedBy: version.changedBy.toString(),
    createdAt: version.createdAt,
    updatedAt: version.updatedAt,
  };
  if (options?.includeAnswerKey) {
    return { ...base, answerConfiguration: version.answerConfiguration ?? null };
  }
  return base;
}
