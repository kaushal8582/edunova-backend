import mongoose from 'mongoose';
import { describe, expect, it } from 'vitest';
import {
  ExamCategory,
  ExamStatus,
  QuestionSourceType,
  QuestionStatus,
  QuestionType,
  QuestionDifficulty,
  QuestionContentFormat,
  SolutionSource,
  SolutionVerificationStatus,
  SyllabusStatus,
  AcademicEntityStatus,
  AcademicLevelType,
  QuestionPaperSource,
  QuestionPaperStatus,
  QuestionAssetType,
} from '../../constants/pyq.constants';
import { MODEL_NAMES } from '../shared/constants';
import {
  AcademicLevel,
  Exam,
  PyqChapter,
  PyqSubject,
  PyqTopic,
  Question,
  QuestionAsset,
  QuestionPaper,
  QuestionSection,
  QuestionSolution,
  QuestionVersion,
  Syllabus,
} from './models';

describe('PYQ Stage 1 models', () => {
  it('registers all Stage 1 model names', () => {
    const expected = [
      MODEL_NAMES.Exam,
      MODEL_NAMES.AcademicLevel,
      MODEL_NAMES.PyqSubject,
      MODEL_NAMES.Syllabus,
      MODEL_NAMES.PyqChapter,
      MODEL_NAMES.PyqTopic,
      MODEL_NAMES.QuestionPaper,
      MODEL_NAMES.QuestionSection,
      MODEL_NAMES.Question,
      MODEL_NAMES.QuestionSolution,
      MODEL_NAMES.QuestionVersion,
      MODEL_NAMES.QuestionAsset,
    ];
    for (const name of expected) {
      expect(mongoose.models[name]).toBeDefined();
    }
  });

  it('creates a valid academic hierarchy and question draft', async () => {
    const userId = new mongoose.Types.ObjectId();

    const exam = await Exam.create({
      name: 'CBSE',
      slug: 'cbse',
      code: 'CBSE',
      category: ExamCategory.SCHOOL,
      status: ExamStatus.ACTIVE,
      createdBy: userId,
    });

    const level = await AcademicLevel.create({
      examId: exam._id,
      name: 'Class 12',
      code: 'CLASS_12',
      levelType: AcademicLevelType.CLASS,
      displayOrder: 12,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: userId,
    });

    const subject = await PyqSubject.create({
      examId: exam._id,
      name: 'Physics',
      slug: 'physics',
      code: 'PHY',
      displayOrder: 1,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: userId,
    });

    const syllabus = await Syllabus.create({
      examId: exam._id,
      academicLevelId: level._id,
      subjectId: subject._id,
      name: 'CBSE Class 12 Physics 2025',
      version: '2025',
      status: SyllabusStatus.ACTIVE,
      createdBy: userId,
    });

    const chapter = await PyqChapter.create({
      examId: exam._id,
      syllabusId: syllabus._id,
      subjectId: subject._id,
      name: 'Electrostatics',
      slug: 'electrostatics',
      chapterNumber: 1,
      displayOrder: 1,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: userId,
    });

    const topic = await PyqTopic.create({
      examId: exam._id,
      syllabusId: syllabus._id,
      subjectId: subject._id,
      chapterId: chapter._id,
      name: 'Coulomb’s Law',
      slug: 'coulombs-law',
      displayOrder: 1,
      status: AcademicEntityStatus.ACTIVE,
      createdBy: userId,
    });

    const paper = await QuestionPaper.create({
      examId: exam._id,
      academicLevelId: level._id,
      syllabusId: syllabus._id,
      subjectId: subject._id,
      title: 'CBSE Class 12 Physics 2024 Set 1',
      year: 2024,
      paperCode: '055/1/1',
      setCode: '1',
      language: 'en',
      source: QuestionPaperSource.OFFICIAL,
      status: QuestionPaperStatus.DRAFT,
      createdBy: userId,
    });

    const section = await QuestionSection.create({
      paperId: paper._id,
      title: 'Section A',
      sectionCode: 'A',
      displayOrder: 1,
      marksPerQuestion: 1,
    });

    const question = await Question.create({
      examId: exam._id,
      academicLevelId: level._id,
      syllabusId: syllabus._id,
      subjectId: subject._id,
      chapterId: chapter._id,
      topicIds: [topic._id],
      paperId: paper._id,
      sectionId: section._id,
      questionNumber: '1',
      source: {
        type: QuestionSourceType.OFFICIAL_PYQ,
        official: {
          year: 2024,
          examName: 'CBSE',
          paperCode: '055/1/1',
          setCode: '1',
          originalQuestionNumber: '1',
        },
      },
      questionType: QuestionType.SINGLE_CHOICE,
      content: {
        format: QuestionContentFormat.RICH_TEXT,
        text: 'Coulomb’s law is about?',
        assets: [],
      },
      options: [
        {
          id: 'a',
          content: { format: QuestionContentFormat.RICH_TEXT, text: 'Force', assets: [] },
          displayOrder: 0,
        },
        {
          id: 'b',
          content: { format: QuestionContentFormat.RICH_TEXT, text: 'Mass', assets: [] },
          displayOrder: 1,
        },
      ],
      answerConfiguration: { correctOptionIds: ['a'] },
      marks: 1,
      negativeMarks: 0,
      difficulty: QuestionDifficulty.EASY,
      status: QuestionStatus.DRAFT,
      createdBy: userId,
    });

    // Default query must NOT leak answerConfiguration
    const listed = await Question.findById(question._id).lean();
    expect(listed).toBeTruthy();
    expect(listed).not.toHaveProperty('answerConfiguration');

    const withAnswer = await Question.findById(question._id)
      .select('+answerConfiguration')
      .lean();
    expect(withAnswer?.answerConfiguration).toEqual({ correctOptionIds: ['a'] });

    const solution = await QuestionSolution.create({
      questionId: question._id,
      questionVersion: 1,
      correctAnswer: { correctOptionIds: ['a'] },
      summary: 'Coulomb’s law describes electrostatic force.',
      steps: [{ order: 1, text: 'Recall F = k q1 q2 / r^2' }],
      verificationStatus: SolutionVerificationStatus.PENDING,
      source: SolutionSource.ADMIN,
      createdBy: userId,
    });

    const solutionListed = await QuestionSolution.findById(solution._id).lean();
    expect(solutionListed).not.toHaveProperty('correctAnswer');

    await QuestionVersion.create({
      questionId: question._id,
      version: 1,
      examId: exam._id,
      subjectId: subject._id,
      chapterId: chapter._id,
      topicIds: [topic._id],
      paperId: paper._id,
      sectionId: section._id,
      questionNumber: '1',
      source: question.source,
      questionType: question.questionType,
      content: question.content,
      options: question.options,
      answerConfiguration: { correctOptionIds: ['a'] },
      marks: 1,
      negativeMarks: 0,
      difficulty: QuestionDifficulty.EASY,
      statusAtVersion: QuestionStatus.DRAFT,
      solutionId: solution._id,
      changedBy: userId,
      changeReason: 'Initial version',
    });

    await QuestionAsset.create({
      questionId: question._id,
      assetType: QuestionAssetType.QUESTION_IMAGE,
      storageKey: `pyq/questions/${question._id}/img-1.png`,
      fileName: 'img-1.png',
      mimeType: 'image/png',
      sizeBytes: 1024,
      uploadedBy: userId,
    });

    // Reject AI labelled as official PYQ
    await expect(
      Question.create({
        subjectId: subject._id,
        source: {
          type: QuestionSourceType.AI_GENERATED,
          official: { year: 2024, examName: 'CBSE' },
        },
        questionType: QuestionType.SINGLE_CHOICE,
        content: {
          format: QuestionContentFormat.RICH_TEXT,
          text: 'bad',
          assets: [],
        },
        marks: 1,
        createdBy: userId,
      })
    ).rejects.toThrow();

    // Self-parent chapter rejected
    await expect(
      PyqChapter.create({
        examId: exam._id,
        syllabusId: syllabus._id,
        subjectId: subject._id,
        name: 'Self',
        slug: 'self-parent',
        parentChapterId: chapter._id, // will set then try self via update path
        displayOrder: 99,
        createdBy: userId,
      }).then(async (doc) => {
        doc.parentChapterId = doc._id;
        await doc.validate();
      })
    ).rejects.toThrow(/own parent/i);
  });

  it('enforces unique exam slug/code', async () => {
    const userId = new mongoose.Types.ObjectId();
    await Exam.create({
      name: 'JEE Main',
      slug: 'jee-main',
      code: 'JEE_MAIN',
      category: ExamCategory.COMPETITIVE,
      createdBy: userId,
    });
    await expect(
      Exam.create({
        name: 'JEE Main Dup',
        slug: 'jee-main',
        code: 'JEE_MAIN_2',
        category: ExamCategory.COMPETITIVE,
        createdBy: userId,
      })
    ).rejects.toThrow();
  });
});
