/**
 * Rule-based question boundary detection.
 * Splits page/paper text into candidate question blocks for admin review.
 * Does NOT infer correct answers.
 */

export interface ExtractedQuestionBlock {
  questionNumber?: string;
  rawText: string;
  startOffset: number;
  endOffset: number;
  confidence: number;
}

const QUESTION_START =
  /(?:^|\n)\s*(?:Q(?:uestion)?\.?\s*|Que\.?\s*)?(\d{1,3})[\).\:\-]\s+/gi;

/**
 * Deterministic sample used when OCR stub returns minimal text (tests / OCR_PROVIDER=stub).
 * Never treated as verified answers.
 */
export const SAMPLE_PYQ_IMPORT_TEXT = `Q1. What is the SI unit of force?
(a) Newton
(b) Joule
(c) Watt
(d) Pascal

Q2. A light year is a unit of:
(a) Time
(b) Distance
(c) Mass
(d) Energy
`;

export interface QuestionBoundaryExtractor {
  extractBlocks(text: string): ExtractedQuestionBlock[];
}

export class RegexQuestionBoundaryExtractor implements QuestionBoundaryExtractor {
  extractBlocks(text: string): ExtractedQuestionBlock[] {
    const normalized = text.replace(/\r\n/g, '\n').trim();
    if (!normalized) return [];

    const matches: Array<{ index: number; number: string; full: string }> = [];
    let m: RegExpExecArray | null;
    const re = new RegExp(QUESTION_START.source, QUESTION_START.flags);
    while ((m = re.exec(normalized)) !== null) {
      matches.push({ index: m.index, number: m[1]!, full: m[0]! });
    }

    if (!matches.length) {
      // Single undifferentiated block — admin must split manually
      return [
        {
          rawText: normalized,
          startOffset: 0,
          endOffset: normalized.length,
          confidence: 0.35,
        },
      ];
    }

    const blocks: ExtractedQuestionBlock[] = [];
    for (let i = 0; i < matches.length; i += 1) {
      const start = matches[i]!.index;
      const end = i + 1 < matches.length ? matches[i + 1]!.index : normalized.length;
      const rawText = normalized.slice(start, end).trim();
      if (!rawText) continue;
      blocks.push({
        questionNumber: matches[i]!.number,
        rawText,
        startOffset: start,
        endOffset: end,
        confidence: 0.75,
      });
    }
    return blocks;
  }
}

export function getQuestionBoundaryExtractor(): QuestionBoundaryExtractor {
  return new RegexQuestionBoundaryExtractor();
}
