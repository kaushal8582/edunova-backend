import { QuestionContentFormat, QuestionType } from '../../../constants/pyq.constants';
import type { ExtractedQuestionBlock } from './question-boundary.extractor';

export interface StructuredImportQuestion {
  questionNumber?: string;
  questionType: typeof QuestionType.SINGLE_CHOICE | typeof QuestionType.SHORT_ANSWER;
  contentText: string;
  options: Array<{ id: string; text: string; displayOrder: number }>;
  /** Never auto-filled from OCR — left undefined for admin. */
  answerConfiguration?: undefined;
  confidence: number;
}

export interface QuestionStructurer {
  structure(block: ExtractedQuestionBlock): StructuredImportQuestion;
}

const OPTION_LINE =
  /^\s*(?:\(([a-dA-D])\)|([a-dA-D])[\).\:]|([a-dA-D])\s*[-–])\s+(.+?)\s*$/;

/**
 * Heuristic structurer: detects MCQ options (a)–(d). No answer inference.
 */
export class HeuristicQuestionStructurer implements QuestionStructurer {
  structure(block: ExtractedQuestionBlock): StructuredImportQuestion {
    const lines = block.rawText.split('\n').map((l) => l.trim()).filter(Boolean);
    const options: StructuredImportQuestion['options'] = [];
    const stemLines: string[] = [];

    for (const line of lines) {
      const opt = line.match(OPTION_LINE);
      if (opt) {
        const letter = (opt[1] || opt[2] || opt[3] || '').toLowerCase();
        const text = (opt[4] || '').trim();
        if (letter && text) {
          options.push({
            id: letter,
            text,
            displayOrder: options.length,
          });
          continue;
        }
      }
      // Skip bare "Q1." prefix line pieces already in stem
      stemLines.push(line);
    }

    // Drop leading "Q1. ..." duplication from first stem line if options found
    let contentText = stemLines.join('\n').trim();
    contentText = contentText.replace(
      /^(?:Q(?:uestion)?\.?\s*|Que\.?\s*)?\d{1,3}[\).\:\-]\s*/i,
      ''
    );

    if (options.length >= 2) {
      return {
        questionNumber: block.questionNumber,
        questionType: QuestionType.SINGLE_CHOICE,
        contentText: contentText || block.rawText,
        options,
        confidence: Math.min(0.9, block.confidence + 0.1),
      };
    }

    return {
      questionNumber: block.questionNumber,
      questionType: QuestionType.SHORT_ANSWER,
      contentText: contentText || block.rawText,
      options: [],
      confidence: block.confidence * 0.8,
    };
  }
}

export function toRichContent(text: string) {
  return {
    format: QuestionContentFormat.RICH_TEXT,
    text,
    assets: [] as [],
  };
}

export function getQuestionStructurer(): QuestionStructurer {
  return new HeuristicQuestionStructurer();
}
