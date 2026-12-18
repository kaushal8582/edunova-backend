import { Types } from 'mongoose';
import {
  AcademicEntityStatus,
  EducationCategoryName,
  ExamAuthorityType,
  ExamCategory,
} from '../../../constants/pyq.constants';
import {
  AcademicLevel,
  EducationCategory,
  Exam,
  ExamAuthority,
  PyqSubject,
  QuestionPaper,
} from '../models';

export const DEFAULT_EDUCATION_CATEGORIES: Array<{
  name: EducationCategoryName;
  label: string;
  description: string;
  sortOrder: number;
}> = [
  {
    name: EducationCategoryName.SCHOOL,
    label: 'School Education',
    description: 'State and national school boards (Class 1–12, streams & subjects)',
    sortOrder: 1,
  },
  {
    name: EducationCategoryName.COLLEGE,
    label: 'College / University',
    description: 'Universities, affiliated colleges, degree programs, sessions & semesters',
    sortOrder: 2,
  },
  {
    name: EducationCategoryName.PROFESSIONAL,
    label: 'Professional Courses',
    description: 'CA, CS, Medical, Law, and council-governed professional exams',
    sortOrder: 3,
  },
  {
    name: EducationCategoryName.COMPETITIVE,
    label: 'Competitive Exams',
    description: 'National and state entrance & recruitment examinations (JEE, NEET, UPSC, SSC)',
    sortOrder: 4,
  },
];

export interface PyqMigrationReport {
  categoriesSeeded: number;
  examsMigrated: number;
  levelsUpdated: number;
  subjectsUpdated: number;
  papersMigrated: number;
  papersFlaggedForReview: number;
}

/**
 * Ensures the 4 core EducationCategory documents exist. Idempotent.
 */
export async function ensureDefaultEducationCategories(
  actorId?: Types.ObjectId
): Promise<Map<EducationCategoryName, Types.ObjectId>> {
  const map = new Map<EducationCategoryName, Types.ObjectId>();
  for (const def of DEFAULT_EDUCATION_CATEGORIES) {
    const doc = await EducationCategory.findOneAndUpdate(
      { name: def.name },
      {
        $setOnInsert: {
          name: def.name,
          label: def.label,
          description: def.description,
          sortOrder: def.sortOrder,
          status: AcademicEntityStatus.ACTIVE,
          ...(actorId ? { createdBy: actorId } : {}),
        },
      },
      { upsert: true, returnDocument: 'after' }
    ).lean();
    if (doc) {
      map.set(def.name, doc._id);
    }
  }
  return map;
}

/**
 * Safe, idempotent migration from legacy PYQ v1 (Exam -> Subject -> Paper)
 * to upgraded PYQ v2 (EducationCategory -> ExamAuthority -> Level/Subject -> PDF Paper).
 *
 * Rules:
 * - Never deletes existing records or legacy fields.
 * - Maps Exam -> ExamAuthority via legacyExamId.
 * - Maps AcademicLevel / PyqSubject / QuestionPaper only where confidently inferable.
 * - Flags incomplete papers (missing originalFile or unmapped structure) with needsAdminReview = true.
 */
export async function migratePyqToV2(actorId?: Types.ObjectId): Promise<PyqMigrationReport> {
  const report: PyqMigrationReport = {
    categoriesSeeded: 0,
    examsMigrated: 0,
    levelsUpdated: 0,
    subjectsUpdated: 0,
    papersMigrated: 0,
    papersFlaggedForReview: 0,
  };

  const beforeCats = await EducationCategory.countDocuments();
  const catMap = await ensureDefaultEducationCategories(actorId);
  const afterCats = await EducationCategory.countDocuments();
  report.categoriesSeeded = Math.max(0, afterCats - beforeCats);

  // 1. Map legacy Exam -> ExamAuthority
  const exams = await Exam.find({}).lean();
  const examToAuthority = new Map<
    string,
    { authorityId: Types.ObjectId; categoryId: Types.ObjectId }
  >();

  for (const exam of exams) {
    const targetCatName =
      exam.category === ExamCategory.SCHOOL
        ? EducationCategoryName.SCHOOL
        : EducationCategoryName.COMPETITIVE;
    const categoryId = catMap.get(targetCatName)!;
    const authorityType =
      exam.category === ExamCategory.SCHOOL
        ? ExamAuthorityType.SCHOOL_BOARD
        : ExamAuthorityType.EXAM_CONDUCTING_BODY;

    let authority = await ExamAuthority.findOne({ legacyExamId: exam._id }).lean();
    if (!authority) {
      // Also match by (shortName, type) so re-runs or pre-seeded authorities don't duplicate
      authority = await ExamAuthority.findOne({
        shortName: exam.code.toUpperCase(),
        type: authorityType,
      }).lean();
    }

    if (!authority) {
      const created = await ExamAuthority.create({
        name: exam.name,
        shortName: exam.code.toUpperCase(),
        type: authorityType,
        educationCategoryId: categoryId,
        country: 'India',
        description: exam.description,
        status:
          exam.status === 'ACTIVE'
            ? AcademicEntityStatus.ACTIVE
            : AcademicEntityStatus.INACTIVE,
        legacyExamId: exam._id,
        createdBy: exam.createdBy ?? actorId,
      });
      authority = created.toObject();
      report.examsMigrated += 1;
    }

    examToAuthority.set(exam._id.toString(), {
      authorityId: authority._id,
      categoryId: authority.educationCategoryId ?? categoryId,
    });
  }

  // 2. Backfill AcademicLevel documents lacking educationCategoryId
  const legacyLevels = await AcademicLevel.find({
    examId: { $exists: true, $ne: null },
    educationCategoryId: { $exists: false },
  }).lean();

  for (const lvl of legacyLevels) {
    const mapped = lvl.examId ? examToAuthority.get(lvl.examId.toString()) : undefined;
    if (!mapped) continue;
    await AcademicLevel.updateOne(
      { _id: lvl._id },
      {
        $set: {
          educationCategoryId: mapped.categoryId,
          authorityId: mapped.authorityId,
          sortOrder: lvl.displayOrder ?? 0,
        },
      }
    );
    report.levelsUpdated += 1;
  }

  // 3. Backfill PyqSubject documents lacking educationCategoryId
  const legacySubjects = await PyqSubject.find({
    examId: { $exists: true, $ne: null },
    educationCategoryId: { $exists: false },
  }).lean();

  for (const sub of legacySubjects) {
    const mapped = sub.examId ? examToAuthority.get(sub.examId.toString()) : undefined;
    if (!mapped) continue;
    await PyqSubject.updateOne(
      { _id: sub._id },
      {
        $set: {
          educationCategoryId: mapped.categoryId,
          authorityId: mapped.authorityId,
        },
      }
    );
    report.subjectsUpdated += 1;
  }

  // 4. Migrate QuestionPaper records safely
  const legacyPapers = await QuestionPaper.find({
    $or: [
      { educationCategoryId: { $exists: false } },
      { educationCategoryId: null },
      { paperYear: { $exists: false } },
    ],
  }).lean();

  for (const paper of legacyPapers) {
    const mapped = paper.examId ? examToAuthority.get(paper.examId.toString()) : undefined;
    const setFields: Record<string, unknown> = {};

    if (!paper.educationCategoryId && mapped) {
      setFields.educationCategoryId = mapped.categoryId;
    }
    if (!paper.authorityId && mapped) {
      setFields.authorityId = mapped.authorityId;
    }
    if (paper.paperYear == null && paper.year != null) {
      setFields.paperYear = paper.year;
    }
    if (!paper.uploadedBy && paper.createdBy) {
      setFields.uploadedBy = paper.createdBy;
    }
    if (!paper.originalFile && paper.sourceDocumentStorageKey) {
      // Preserve reference to legacy stored document, still flag for admin verification
      const name = paper.sourceDocumentStorageKey.split('/').pop() || 'legacy-paper.pdf';
      setFields.originalFile = {
        storageProvider: 'legacy',
        fileKey: paper.sourceDocumentStorageKey,
        originalFileName: name,
        mimeType: 'application/pdf',
        fileSize: 1,
      };
    }

    const hasOriginalPdf = Boolean(paper.originalFile || setFields.originalFile);
    const hasCategory = Boolean(paper.educationCategoryId || setFields.educationCategoryId);
    const hasYear = Boolean(paper.paperYear ?? setFields.paperYear);

    if (!hasOriginalPdf || !hasCategory || !hasYear) {
      setFields.needsAdminReview = true;
      report.papersFlaggedForReview += 1;
    }

    if (Object.keys(setFields).length > 0) {
      await QuestionPaper.updateOne({ _id: paper._id }, { $set: setFields });
      report.papersMigrated += 1;
    }
  }

  return report;
}
