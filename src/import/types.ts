import type { Resume } from '../model/resume';

/** A positioned text fragment from a PDF page (pdf.js text item). */
export interface TextItem {
  str: string;
  page: number;
  /** Left edge and baseline, in PDF points (y grows upwards). */
  x: number;
  y: number;
  width: number;
  size: number;
  bold: boolean;
}

/** One visual line of text, from a PDF or a DOCX paragraph. */
export interface Line {
  /** Text; a tab marks a wide horizontal gap (e.g. right-aligned dates). */
  text: string;
  page: number;
  size: number;
  bold: boolean;
  /** Left and right edge of the line (PDF only; 0 for DOCX). */
  x: number;
  right: number;
  /** DOCX heading level (1-6), 0 if none. */
  heading: number;
  /** True for list items (DOCX <li>). */
  listItem: boolean;
  /** True when the line is known to start a new paragraph (DOCX paragraphs). */
  paragraphStart: boolean;
}

export type ImportSource = 'linkedin' | 'resume';

export interface ImportResult {
  fileName: string;
  source: ImportSource;
  resume: Resume;
  /** Text we could not place in any field. */
  unmatched: string[];
  /** Notices for the user, e.g. "This didn't look like a LinkedIn PDF". */
  notices: string[];
  /** The file's plain text, in reading order, for the optional AI reader. */
  text: string;
  /** Who filled the fields: the built-in rules or the user's AI provider. */
  readBy: 'rules' | 'ai';
  /** Why the AI reading failed or stopped, when the built-in reading is shown instead. */
  aiError?: string;
  /** The other reading of the same file, so the user can switch back. */
  alternative?: ImportResult;
}

export class ImportError extends Error {}
