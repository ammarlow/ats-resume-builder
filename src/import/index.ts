import { extractDocxLines, textToLines } from './docxText';
import { isLinkedInPdf, linkedInPlainText, parseLinkedInPdf } from './linkedinPdf';
import { buildLines, extractPdfItems, itemsToPlainText } from './pdfText';
import { parseResumeLines } from './resumeParser';
import { ImportError, type ImportResult, type ImportSource } from './types';

export const ACCEPTED_FILES = '.pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';
const MAX_BYTES = 15 * 1024 * 1024;

/** Read a file chosen by the user and turn it into resume data. */
export async function importFile(file: File, expected: ImportSource): Promise<ImportResult> {
  if (file.size > MAX_BYTES) throw new ImportError('That file is larger than 15 MB. Please choose a smaller file.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  return importBytes(file.name, bytes, expected);
}

export async function importBytes(fileName: string, bytes: Uint8Array, expected: ImportSource): Promise<ImportResult> {
  const ext = fileName.toLowerCase().split('.').pop() ?? '';
  const notices: string[] = [];
  const isPdf = ext === 'pdf' || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46);
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b;

  if (isPdf) {
    let items;
    try {
      items = await extractPdfItems(bytes);
    } catch (e) {
      const msg = e instanceof Error ? e.message : '';
      if (/password/i.test(msg)) throw new ImportError('This PDF is password-protected. Remove the password and try again.');
      throw new ImportError("This PDF couldn't be opened. It may be damaged. Try exporting it again.");
    }
    const textLength = items.reduce((n, i) => n + i.str.trim().length, 0);
    if (textLength < 30) {
      throw new ImportError(
        'This PDF has no readable text. It is probably a scanned image. ATS systems can’t read it either, so upload a text-based PDF or a Word (.docx) file instead.',
      );
    }
    if (isLinkedInPdf(items)) {
      const { resume, unmatched } = parseLinkedInPdf(items);
      return { fileName, source: 'linkedin', resume, unmatched, notices, text: linkedInPlainText(items), readBy: 'rules' };
    }
    if (expected === 'linkedin') {
      notices.push("This file doesn't look like a LinkedIn profile PDF, so it was read as a regular resume.");
    }
    const { resume, unmatched } = parseResumeLines(buildLines(items));
    return { fileName, source: 'resume', resume, unmatched, notices, text: itemsToPlainText(items), readBy: 'rules' };
  }

  if (ext === 'docx' || isZip) {
    let lines;
    try {
      lines = await extractDocxLines(bytes);
    } catch {
      throw new ImportError("This Word file couldn't be read. Try saving it again as .docx or exporting it as PDF.");
    }
    if (expected === 'linkedin') notices.push('LinkedIn profiles are PDFs. This Word file was read as a regular resume.');
    const { resume, unmatched } = parseResumeLines(lines);
    const text = lines.map((l) => l.text.replace(/\t+/g, ' | ')).join('\n');
    return { fileName, source: 'resume', resume, unmatched, notices, text, readBy: 'rules' };
  }

  if (ext === 'doc') {
    throw new ImportError('Old Word (.doc) files aren’t supported. Open it in Word or Google Docs and save it as .docx or PDF.');
  }

  if (ext === 'txt') {
    const text = new TextDecoder().decode(bytes);
    const { resume, unmatched } = parseResumeLines(textToLines(text));
    return { fileName, source: 'resume', resume, unmatched, notices, text, readBy: 'rules' };
  }

  throw new ImportError('Please choose a PDF, Word (.docx) or text (.txt) file.');
}

export { ImportError };
