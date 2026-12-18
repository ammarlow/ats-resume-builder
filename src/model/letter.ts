/**
 * A cover letter. Each resume has one. The letterhead (name and contact
 * details) comes from the resume, so the two always match.
 */
export interface CoverLetter {
  /** The employer, shown above the greeting. */
  company: string;
  /** The hiring manager's name. Empty → "Dear Hiring Manager,". */
  recipient: string;
  /** The letter itself: paragraphs separated by blank lines, without greeting or sign-off. */
  body: string;
  /** The sign-off above the name, e.g. "Sincerely,". */
  closing: string;
}

export const CLOSINGS = ['Sincerely,', 'Kind regards,', 'Best regards,', 'Thank you,'];

export function emptyLetter(): CoverLetter {
  return { company: '', recipient: '', body: '', closing: 'Sincerely,' };
}

export function normalizeLetter(input: unknown): CoverLetter {
  const base = emptyLetter();
  if (!input || typeof input !== 'object') return base;
  const l = input as Partial<Record<keyof CoverLetter, unknown>>;
  const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  return {
    company: str(l.company, ''),
    recipient: str(l.recipient, ''),
    body: str(l.body, ''),
    closing: str(l.closing, base.closing),
  };
}

export const isLetterEmpty = (l: CoverLetter) => !l.body.trim() && !l.company.trim() && !l.recipient.trim();

/** The letter's paragraphs: split on blank lines, with line breaks inside a paragraph kept as spaces. */
export function letterParagraphs(body: string): string[] {
  return body
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').trim())
    .filter(Boolean);
}

export function wordCount(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/** True when the text already starts with a greeting such as "Dear Ms. Lee,". */
export const hasGreeting = (paragraph: string) => /^(dear|hello|hi|to whom)\b/i.test(paragraph.trim()) && paragraph.length < 80;

/** True when the text is a sign-off such as "Sincerely," or "Best regards, Jordan". */
export const isSignOff = (paragraph: string) =>
  /^(sincerely|best|kind regards|warm regards|regards|yours|thank you|thanks|respectfully|cheers)\b[^.!?]{0,60}$/i.test(paragraph.trim());

export function greetingFor(l: CoverLetter): string {
  return `Dear ${l.recipient.trim() || 'Hiring Manager'},`;
}

/** "December 17, 2026": spelled out, so it reads the same everywhere. */
export function letterDate(d = new Date()): string {
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
}
