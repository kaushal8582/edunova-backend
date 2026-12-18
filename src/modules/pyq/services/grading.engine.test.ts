import { describe, expect, it } from 'vitest';
import { QuestionType } from '../../../constants/pyq.constants';
import { gradeAnswer } from './grading.engine';

describe('grading engine', () => {
  it('grades single choice with negative marking', () => {
    const key = { type: QuestionType.SINGLE_CHOICE, correctOptionIds: ['b'] };
    expect(
      gradeAnswer({
        questionType: QuestionType.SINGLE_CHOICE,
        answerConfiguration: key,
        studentAnswer: { selectedOptionIds: ['b'] },
        marks: 4,
        negativeMarks: 1,
      })
    ).toEqual({ isCorrect: true, marksAwarded: 4, pendingManualReview: false });

    expect(
      gradeAnswer({
        questionType: QuestionType.SINGLE_CHOICE,
        answerConfiguration: key,
        studentAnswer: { selectedOptionIds: ['a'] },
        marks: 4,
        negativeMarks: 1,
      })
    ).toEqual({ isCorrect: false, marksAwarded: -1, pendingManualReview: false });
  });

  it('grades numerical with tolerance and fill blanks', () => {
    expect(
      gradeAnswer({
        questionType: QuestionType.NUMERICAL,
        answerConfiguration: {
          type: QuestionType.NUMERICAL,
          value: 3.14,
          tolerance: 0.01,
        },
        studentAnswer: { value: 3.141 },
        marks: 2,
        negativeMarks: 0,
      }).isCorrect
    ).toBe(true);

    expect(
      gradeAnswer({
        questionType: QuestionType.FILL_BLANK,
        answerConfiguration: {
          type: QuestionType.FILL_BLANK,
          acceptedAnswers: ['Newton', 'N'],
          caseSensitive: false,
        },
        studentAnswer: { value: ' newton ' },
        marks: 1,
        negativeMarks: 0,
      }).isCorrect
    ).toBe(true);
  });

  it('leaves subjective pending', () => {
    const result = gradeAnswer({
      questionType: QuestionType.SHORT_ANSWER,
      answerConfiguration: {
        type: QuestionType.SHORT_ANSWER,
        modelAnswer: 'Work = F.d',
      },
      studentAnswer: { text: 'Force times displacement' },
      marks: 2,
      negativeMarks: 0,
    });
    expect(result.pendingManualReview).toBe(true);
    expect(result.isCorrect).toBeNull();
  });
});
