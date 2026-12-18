import { pdf } from '@react-pdf/renderer';
import type { CoverLetter } from '../model/letter';
import type { Resume } from '../model/resume';
import { LetterDocument } from './LetterDocument';
import { ResumeDocument } from './ResumeDocument';

// Every edit makes a new resume object, so the PDF of an unchanged resume can be
// shared by the preview, the download and "What the ATS sees".
const made = new WeakMap<Resume, Promise<Blob>>();

/** Render the resume to a PDF blob (browser). */
export function renderResumeBlob(resume: Resume): Promise<Blob> {
  let blob = made.get(resume);
  if (!blob) {
    blob = pdf(<ResumeDocument resume={resume} />).toBlob();
    made.set(resume, blob);
    blob.catch(() => made.delete(resume));
  }
  return blob;
}

/** Render the cover letter to a PDF blob (browser), with the resume's letterhead and template. */
export function renderLetterBlob(resume: Resume, letter: CoverLetter): Promise<Blob> {
  return pdf(<LetterDocument resume={resume} letter={letter} />).toBlob();
}

/** "Jordan_Rivera" from the name on the resume, safe for any file system. */
function fileStem(resume: Resume): string {
  return resume.contact.fullName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .trim()
    .replace(/\s+/g, '_');
}

/** "Jordan_Rivera_Resume.pdf" — a plain, ATS- and recruiter-friendly file name. */
export function resumeFileName(resume: Resume): string {
  return `${fileStem(resume) || 'My'}_Resume.pdf`;
}

/** "Jordan_Rivera_Cover_Letter.pdf" */
export function letterFileName(resume: Resume): string {
  return `${fileStem(resume) || 'My'}_Cover_Letter.pdf`;
}
