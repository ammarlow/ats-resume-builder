/**
 * "What the ATS sees": read the finished PDF back the way an applicant
 * tracking system does (text only, top to bottom, sorted into fields) and
 * compare what came out with what the person wrote.
 */
import { importBytes } from '../import';
import { formatDate, formatRange } from '../model/dates';
import type { Resume, SectionId } from '../model/resume';
import { sanitizeText } from '../pdf/sanitize';

export type ReadStatus = 'ok' | 'different' | 'missing';

export interface ReadField {
  label: string;
  /** What the resume says. */
  expected: string;
  /** What was read back from the PDF ('' when nothing was found). */
  found: string;
  status: ReadStatus;
  /** Extra detail, e.g. "3 of 4 bullet points read correctly". */
  note?: string;
  target?: { section: SectionId | 'contact'; path?: string };
}

export interface ReadGroup {
  title: string;
  fields: ReadField[];
}

export interface ReadBackResult {
  groups: ReadGroup[];
  ok: number;
  total: number;
  /** The PDF's plain text, in reading order. */
  text: string;
  /** Lines the reader couldn't sort into any field. */
  unmatched: string[];
}

/** What the PDF prints: the same character clean-up, without list markers. */
const pdfText = (s: string) => sanitizeText(s ?? '').replace(/^[•\-–—*·]\s*/, '').trim();
const norm = (s: string) => pdfText(s).toLowerCase().replace(/\s+/g, ' ');
const normUrl = (s: string) => norm(s).replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/$/, '');
const digits = (s: string) => s.replace(/\D/g, '');
const lines = (list: string[]) => list.map(norm).filter(Boolean);
const sameList = (a: string[], b: string[]) => {
  const x = lines(a);
  const y = lines(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

function status(found: string, same: boolean): ReadStatus {
  if (same) return 'ok';
  return found.trim() ? 'different' : 'missing';
}

/** "3 of 4 bullet points read correctly" when some were not. */
function bulletNote(expected: string[], found: string[], what = 'bullet point'): string | undefined {
  const want = lines(expected);
  if (!want.length) return undefined;
  const got = new Set(lines(found));
  const n = want.filter((b) => got.has(b)).length;
  if (n === want.length) return `${n} ${what}${n === 1 ? '' : 's'}`;
  return `${n} of ${want.length} ${what}s read correctly`;
}

export function compareReadBack(original: Resume, parsed: Resume): ReadGroup[] {
  const hidden = new Set(original.settings.hiddenSections);
  const fmt = original.settings.dateFormat;
  const groups: ReadGroup[] = [];

  // Contact details
  const c = original.contact;
  const p = parsed.contact;
  const contact: ReadField[] = [];
  const addContact = (key: keyof typeof c, label: string, same: (a: string, b: string) => boolean) => {
    if (!pdfText(c[key])) return;
    contact.push({
      label,
      expected: pdfText(c[key]),
      found: pdfText(p[key]),
      status: status(p[key], same(c[key], p[key])),
      target: { section: 'contact', path: `contact.${key}` },
    });
  };
  addContact('fullName', 'Name', (a, b) => norm(a) === norm(b));
  addContact('headline', 'Headline', (a, b) => norm(a) === norm(b));
  addContact('email', 'Email', (a, b) => norm(a) === norm(b));
  addContact('phone', 'Phone', (a, b) => !!digits(a) && digits(a) === digits(b));
  addContact('location', 'Location', (a, b) => norm(a) === norm(b));
  addContact('linkedin', 'LinkedIn', (a, b) => normUrl(a) === normUrl(b));
  addContact('website', 'Website', (a, b) => normUrl(a) === normUrl(b));
  if (contact.length) groups.push({ title: 'Contact details', fields: contact });

  // Summary
  if (!hidden.has('summary') && pdfText(original.summary)) {
    groups.push({
      title: 'Summary',
      fields: [{
        label: 'Summary',
        expected: pdfText(original.summary),
        found: pdfText(parsed.summary),
        status: status(parsed.summary, norm(original.summary) === norm(parsed.summary)),
        target: { section: 'summary', path: 'summary' },
      }],
    });
  }

  // Work experience: one line per job
  if (!hidden.has('experience')) {
    const jobs = original.experience.filter((e) => pdfText(e.title) || pdfText(e.company));
    const fields = jobs.map((e, i): ReadField => {
      const key = (x: typeof e) => `${norm(x.title)}|${norm(x.company)}`;
      const got = parsed.experience.find((x) => key(x) === key(e)) ?? parsed.experience[i];
      const describe = (x: typeof e) =>
        [pdfText(x.title), pdfText(x.company), pdfText(x.location), formatRange(x.start, x.end, x.current, fmt)].filter(Boolean).join(' · ');
      const same =
        !!got && key(got) === key(e) && norm(got.location) === norm(e.location) &&
        got.start === e.start && got.end === e.end && got.current === e.current && sameList(got.bullets, e.bullets);
      return {
        label: pdfText(e.title) || pdfText(e.company),
        expected: describe(e),
        found: got ? describe(got) : '',
        status: same ? 'ok' : got ? 'different' : 'missing',
        note: bulletNote(e.bullets, got?.bullets ?? []),
        target: { section: 'experience', path: `experience.${e.id}.title` },
      };
    });
    if (fields.length) groups.push({ title: 'Work experience', fields });
  }

  // Education: one line per school
  if (!hidden.has('education')) {
    const schools = original.education.filter((e) => pdfText(e.school) || pdfText(e.degree));
    const fields = schools.map((e, i): ReadField => {
      const key = (x: typeof e) => `${norm(x.school)}|${norm(x.degree)}|${norm(x.field)}`;
      const got = parsed.education.find((x) => key(x) === key(e)) ?? parsed.education[i];
      const describe = (x: typeof e) =>
        [pdfText(x.school), [pdfText(x.degree), pdfText(x.field)].filter(Boolean).join(' in '), pdfText(x.gpa) ? `GPA ${pdfText(x.gpa)}` : '', formatRange(x.start, x.end, false, fmt)]
          .filter(Boolean)
          .join(' · ');
      const same =
        !!got && key(got) === key(e) && norm(got.location) === norm(e.location) && norm(got.gpa) === norm(e.gpa) &&
        got.start === e.start && got.end === e.end && sameList(got.details, e.details);
      return {
        label: pdfText(e.school) || pdfText(e.degree),
        expected: describe(e),
        found: got ? describe(got) : '',
        status: same ? 'ok' : got ? 'different' : 'missing',
        note: bulletNote(e.details, got?.details ?? [], 'detail'),
        target: { section: 'education', path: `education.${e.id}.school` },
      };
    });
    if (fields.length) groups.push({ title: 'Education', fields });
  }

  // Skills: every skill should come back
  if (!hidden.has('skills')) {
    const want = original.skills.flatMap((g) => g.items).map(pdfText).filter(Boolean);
    if (want.length) {
      const got = new Set(parsed.skills.flatMap((g) => g.items).map(norm));
      const missing = want.filter((s) => !got.has(norm(s)));
      const n = want.length - missing.length;
      groups.push({
        title: 'Skills',
        fields: [{
          label: 'Skills',
          expected: `${want.length} skills`,
          found: n === want.length ? `All ${n} skills, as keywords: ${want.join(', ')}` : `${n} of ${want.length} skills`,
          status: missing.length ? (n ? 'different' : 'missing') : 'ok',
          note: missing.length ? `Not found: ${missing.join(', ')}` : undefined,
          target: { section: 'skills' },
        }],
      });
    }
  }

  // The smaller sections: each entry should come back whole
  const entries = <T,>(
    section: SectionId,
    title: string,
    list: T[],
    back: T[],
    name: (x: T) => string,
    sig: (x: T) => string,
    show: (x: T) => string,
  ) => {
    if (hidden.has(section)) return;
    const fields = list.filter((x) => pdfText(name(x))).map((x, i): ReadField => {
      const match = back.find((y) => sig(y) === sig(x));
      const near = match ?? back.find((y) => norm(name(y)) === norm(name(x))) ?? back[i];
      return {
        label: pdfText(name(x)),
        expected: show(x),
        found: near ? show(near) : '',
        status: match ? 'ok' : near ? 'different' : 'missing',
        target: { section },
      };
    });
    if (fields.length) groups.push({ title, fields });
  };
  entries('projects', 'Projects', original.projects, parsed.projects, (x) => x.name,
    (x) => [norm(x.name), normUrl(x.link), x.start, x.end, lines(x.bullets).join('\n')].join('|'),
    (x) => [pdfText(x.name), pdfText(x.link), formatRange(x.start, x.end, false, fmt), x.bullets.some((b) => pdfText(b)) ? `${lines(x.bullets).length} bullet points` : ''].filter(Boolean).join(' · '));
  entries('certifications', 'Certifications', original.certifications, parsed.certifications, (x) => x.name,
    (x) => [norm(x.name), norm(x.issuer), x.date].join('|'),
    (x) => [pdfText(x.name), pdfText(x.issuer), formatDate(x.date, fmt)].filter(Boolean).join(' · '));
  entries('languages', 'Languages', original.languages, parsed.languages, (x) => x.name,
    (x) => [norm(x.name), norm(x.proficiency)].join('|'),
    (x) => [pdfText(x.name), pdfText(x.proficiency)].filter(Boolean).join(' · '));

  for (const s of original.custom) {
    const id: SectionId = `custom:${s.id}`;
    if (hidden.has(id)) continue;
    const back = parsed.custom.find((x) => norm(x.title) === norm(s.title))?.entries ?? [];
    const label = (e: (typeof s.entries)[number]) => pdfText(e.heading) || pdfText(e.subheading) || pdfText(e.bullets.find((b) => pdfText(b)) ?? '');
    // Sections like Awards or Interests are free text to an ATS: what matters is that all the words come
    // through, not whether "2022" is read as part of the title or as its date.
    const words = (e: (typeof s.entries)[number]) => [e.heading, e.subheading, e.dates, ...e.bullets].map(norm).filter(Boolean).join(' ');
    entries(id, pdfText(s.title) || 'Additional Information', s.entries, back, label, words,
      (e) => [pdfText(e.heading), pdfText(e.subheading), pdfText(e.dates)].filter(Boolean).join(' ') || label(e));
  }

  return groups;
}

/** Read a resume's PDF back and compare it with the resume. */
export async function readBackPdf(resume: Resume, pdf: Uint8Array): Promise<ReadBackResult> {
  const result = await importBytes('resume.pdf', pdf, 'resume');
  const groups = compareReadBack(resume, result.resume);
  const fields = groups.flatMap((g) => g.fields);
  return {
    groups,
    ok: fields.filter((f) => f.status === 'ok').length,
    total: fields.length,
    text: result.text,
    unmatched: result.unmatched,
  };
}
