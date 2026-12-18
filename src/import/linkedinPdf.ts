import { findDateRange, findSingleDate } from '../model/dates';
import {
  emptyResume, newCertification, newCustomEntry, newCustomSection, newEducation, newExperience, newLanguage,
  newSkillGroup,
} from '../model/factories';
import type { Resume } from '../model/resume';
import { EMAIL_RE, findPhone } from './patterns';
import { buildLines } from './pdfText';
import type { ParseOutput } from './resumeParser';
import { bodySize, mergeWrapped } from './textUtils';
import type { Line, TextItem } from './types';

/**
 * Parser for the PDF LinkedIn makes with Profile → More → Save to PDF.
 * Page 1 has a left sidebar (Contact, Top Skills, Languages, Certifications,
 * Honors-Awards…) and a main column (name, headline, location, Summary,
 * Experience, Education). Every rule here is based on that fixed layout.
 */

const FOOTER_RE = /^Page\s+\d+\s+of\s+\d+$/i;
const SIDEBAR_HEADINGS = [
  'Contact', 'Top Skills', 'Skills', 'Languages', 'Certifications', 'Honors-Awards', 'Publications', 'Patents',
];
const MAIN_HEADINGS = ['Summary', 'Experience', 'Education', 'Volunteer Experience', 'Projects', 'Licenses & Certifications'];
const DURATION_ONLY_RE = /^(?:\d+\s+years?(?:\s+\d+\s+months?)?|\d+\s+months?|less than a year)$/i;

export function isLinkedInPdf(items: TextItem[]): boolean {
  const page1 = items.filter((i) => i.page === 1).map((i) => i.str.trim());
  const hasContact = page1.includes('Contact');
  const hasSection = page1.some((s) => ['Top Skills', 'Experience', 'Summary', 'Languages', 'Certifications'].includes(s));
  const hasFooter = buildLines(items).some((l) => FOOTER_RE.test(l.text.replace(/\t/g, ' ')));
  return hasContact && hasSection && hasFooter;
}

/** Split LinkedIn's PDF into its left sidebar and main column, as lines. */
export function linkedInColumns(items: TextItem[]): { side: Line[]; main: Line[] } {
  const page1 = items.filter((i) => i.page === 1);
  const contact = page1.find((i) => i.str.trim() === 'Contact');
  const biggest = page1.reduce((a, b) => (b.size > a.size ? b : a), page1[0]);
  const pageRight = Math.max(...items.map((i) => i.x + i.width));
  const splitX = contact && biggest && biggest.x > contact.x + 40 ? biggest.x - 4 : pageRight * 0.33;

  // Separate the sidebar from the main column, per page (later pages may have no sidebar).
  const sideItems: TextItem[] = [];
  const mainItems: TextItem[] = [];
  const pages = [...new Set(items.map((i) => i.page))];
  for (const p of pages) {
    const pageItems = items.filter((i) => i.page === p);
    const hasSide = pageItems.some((i) => i.x < splitX) && pageItems.some((i) => i.x >= splitX);
    for (const it of pageItems) (hasSide && it.x < splitX ? sideItems : mainItems).push(it);
  }

  const notFooter = (l: Line) => !FOOTER_RE.test(l.text.replace(/\t/g, ' '));
  return {
    side: buildLines(sideItems).filter(notFooter).map(tidy),
    main: buildLines(mainItems).filter(notFooter).map(tidy),
  };
}

/** LinkedIn's PDF as plain text: the sidebar first, then the main column. */
export function linkedInPlainText(items: TextItem[]): string {
  const { side, main } = linkedInColumns(items);
  const text = (lines: Line[]) => lines.map((l) => l.text.replace(/\t+/g, ' ')).join('\n');
  return `${text(side)}\n\n${text(main)}`.trim();
}

export function parseLinkedInPdf(items: TextItem[]): ParseOutput {
  const resume = emptyResume();
  const unmatched: string[] = [];
  const { side, main } = linkedInColumns(items);

  parseSidebar(side, resume, unmatched);
  parseMain(main, resume, unmatched);
  return { resume, unmatched };
}

function tidy(l: Line): Line {
  return { ...l, text: l.text.replace(/\t/g, ' ').replace(/[\u00a0]/g, ' ').replace(/\s+/g, ' ').trim() };
}

function splitByHeadings(lines: Line[], headings: string[], minSize = 0) {
  const out: { title: string; lines: Line[] }[] = [];
  const before: Line[] = [];
  for (const l of lines) {
    if (headings.includes(l.text) && l.size >= minSize) {
      out.push({ title: l.text, lines: [] });
    } else if (out.length) out[out.length - 1].lines.push(l);
    else before.push(l);
  }
  return { before, sections: out };
}

/* ------------------------------------------------------------------ */
/* Sidebar                                                             */
/* ------------------------------------------------------------------ */

function parseSidebar(lines: Line[], r: Resume, unmatched: string[]) {
  const { before, sections } = splitByHeadings(lines, SIDEBAR_HEADINGS);
  unmatched.push(...before.map((l) => l.text));
  for (const s of sections) {
    switch (s.title) {
      case 'Contact':
        parseContact(s.lines, r, unmatched);
        break;
      case 'Top Skills':
      case 'Skills': {
        const items = s.lines.map((l) => l.text).filter(Boolean);
        if (items.length) r.skills.push(newSkillGroup({ items }));
        break;
      }
      case 'Languages':
        for (const text of joinParens(s.lines.map((l) => l.text))) {
          const m = /^(.+?)\s*\((.+)\)$/.exec(text);
          r.languages.push(newLanguage(m ? { name: m[1].trim(), proficiency: m[2].trim() } : { name: text }));
        }
        break;
      case 'Certifications':
        for (const name of mergeWrapped(s.lines)) r.certifications.push(newCertification({ name }));
        break;
      default: {
        const title = s.title === 'Honors-Awards' ? 'Honors & Awards' : s.title;
        const entries = mergeWrapped(s.lines).map((heading) => newCustomEntry({ heading }));
        if (entries.length) {
          const section = newCustomSection({ title, entries });
          r.custom.push(section);
          r.settings.sectionOrder.push(`custom:${section.id}`);
        }
      }
    }
  }
}

/** Re-join "English (Full Professional" + "Proficiency)" across lines. */
function joinParens(texts: string[]): string[] {
  const out: string[] = [];
  let buf = '';
  for (const t of texts) {
    buf = buf ? `${buf} ${t}` : t;
    const open = (buf.match(/\(/g) ?? []).length;
    const close = (buf.match(/\)/g) ?? []).length;
    if (open <= close) {
      out.push(buf);
      buf = '';
    }
  }
  if (buf) out.push(buf);
  return out;
}

/**
 * Contact lines look like "www.linkedin.com/in/jane-doe (LinkedIn)",
 * "+1 555 0100 (Mobile)", "janedoe.dev (Personal)" or a bare email.
 * Long URLs wrap, so text is buffered until a "(Label)" closes it.
 */
function parseContact(lines: Line[], r: Resume, unmatched: string[]) {
  const c = r.contact;
  let buf = '';
  const take = (value: string, label: string) => {
    const v = value.trim();
    if (!v) return;
    const l = label.toLowerCase();
    if (l === 'linkedin' || /linkedin\.com/i.test(v)) {
      if (!c.linkedin) c.linkedin = v.replace(/\s+/g, '');
    } else if (['mobile', 'home', 'work', 'phone', 'other phone'].includes(l) || (!l && findPhone(v))) {
      if (!c.phone) c.phone = v;
    } else if (l || /\.[a-z]{2,}(\/|$)/i.test(v)) {
      if (!c.website) c.website = v.replace(/\s+/g, '');
      else unmatched.push(`${v}${l ? ` (${label})` : ''}`);
    } else unmatched.push(v);
  };
  for (const { text } of lines) {
    const email = EMAIL_RE.exec(text);
    if (email && email[0].length >= text.length - 1) {
      if (!c.email) c.email = email[0];
      continue;
    }
    buf += buf && !/[-/.]$/.test(buf) ? ` ${text}` : text;
    const m = /^(.*?)\s*\(([^()]+)\)$/.exec(buf);
    if (m) {
      take(m[1].replace(/\s+/g, /linkedin|\.|\//i.test(m[1]) ? '' : ' '), m[2]);
      buf = '';
    }
  }
  if (buf) take(buf, '');
}

/* ------------------------------------------------------------------ */
/* Main column                                                         */
/* ------------------------------------------------------------------ */

function parseMain(lines: Line[], r: Resume, unmatched: string[]) {
  const headingSize = Math.max(0, ...lines.filter((l) => MAIN_HEADINGS.includes(l.text)).map((l) => l.size)) - 0.5;
  const { before, sections } = splitByHeadings(lines, MAIN_HEADINGS, headingSize);

  // Header: name (largest), headline (may wrap), location (last line).
  if (before.length) {
    const nameLine = before.reduce((a, b) => (b.size > a.size ? b : a));
    const ni = before.indexOf(nameLine);
    r.contact.fullName = nameLine.text;
    unmatched.push(...before.slice(0, ni).map((l) => l.text));
    const rest = before.slice(ni + 1);
    if (rest.length >= 2) {
      r.contact.location = rest[rest.length - 1].text;
      r.contact.headline = rest.slice(0, -1).map((l) => l.text).join(' ');
    } else if (rest.length === 1) {
      if (/,|Area$/.test(rest[0].text) && rest[0].text.split(' ').length <= 7) r.contact.location = rest[0].text;
      else r.contact.headline = rest[0].text;
    }
  }

  for (const s of sections) {
    switch (s.title) {
      case 'Summary':
        r.summary = mergeWrapped(s.lines).join('\n');
        break;
      case 'Experience':
        parseExperience(s.lines, r, unmatched);
        break;
      case 'Education':
        parseEducation(s.lines, r, unmatched);
        break;
      default: {
        const section = newCustomSection({
          title: s.title,
          entries: [newCustomEntry({ bullets: mergeWrapped(s.lines) })],
        });
        r.custom.push(section);
        r.settings.sectionOrder.push(`custom:${section.id}`);
      }
    }
  }
}

function isDateLine(text: string): boolean {
  const range = findDateRange(text);
  if (!range) return false;
  const rest = (text.slice(0, range.index) + text.slice(range.index + range.match.length))
    .replace(/\([^)]*\)/g, '')
    .trim();
  return rest === '';
}

const looksLikeLocation = (text: string) =>
  text.length <= 70 &&
  !/[.!?:]$/.test(text) &&
  text.split(/\s+/).length <= 8 &&
  (/,/.test(text) || /\b(?:Area|Remote|Hybrid|On-site|Metropolitan|Region|United States|United Kingdom)$/i.test(text));

function parseExperience(lines: Line[], r: Resume, unmatched: string[]) {
  const dateIdx = lines.map((l, i) => (isDateLine(l.text) ? i : -1)).filter((i) => i >= 0);
  if (dateIdx.length === 0) {
    unmatched.push(...lines.map((l) => l.text));
    return;
  }
  const body = bodySize(lines.filter((_, i) => !dateIdx.includes(i)));
  const titleSize = lines[dateIdx[0] - 1]?.size ?? body;
  // The role title is the line right above each date line.
  const roles = new Set<number>(dateIdx.map((d) => d - 1).filter((j) => j >= 0 && !dateIdx.includes(j)));
  const sameAsBody = Math.abs(titleSize - body) < 0.3;
  // Company names are set larger than body text (or bold, when sizes match).
  const headingLike = (l: Line, i: number) =>
    !roles.has(i) && !dateIdx.includes(i) && !DURATION_ONLY_RE.test(l.text) &&
    (l.size > body + 0.3 || (sameAsBody && l.bold));

  let company = '';
  let companyBuf: string[] = [];
  let titleBuf: string[] = [];
  let cur: ReturnType<typeof newExperience> | null = null;
  let bodyLines: Line[] = [];
  let lastDate = -10;

  const finish = () => {
    if (cur) {
      cur.bullets = mergeWrapped(bodyLines);
      r.experience.push(cur);
    }
    cur = null;
    bodyLines = [];
  };

  lines.forEach((l, i) => {
    if (DURATION_ONLY_RE.test(l.text)) return; // total time at a company
    if (dateIdx.includes(i)) {
      finish();
      const range = findDateRange(l.text)!;
      if (companyBuf.length) {
        company = companyBuf.join(' ');
        companyBuf = [];
      }
      cur = newExperience({
        title: titleBuf.join(' '),
        company,
        start: range.start,
        end: range.end,
        current: range.current,
      });
      if (!company) r.importFlags[`experience.${cur.id}.company`] = true;
      titleBuf = [];
      lastDate = i;
      return;
    }
    if (roles.has(i)) {
      titleBuf.push(l.text);
      return;
    }
    if (headingLike(l, i) && !(cur && i === lastDate + 1)) {
      finish();
      companyBuf.push(l.text);
      return;
    }
    if (cur && i === lastDate + 1 && looksLikeLocation(l.text)) {
      (cur as ReturnType<typeof newExperience>).location = l.text;
      return;
    }
    if (cur) bodyLines.push(l);
    else unmatched.push(l.text);
  });
  finish();
}

function parseEducation(lines: Line[], r: Resume, unmatched: string[]) {
  const body = bodySize(lines);
  const schoolSize = Math.max(...lines.map((l) => l.size));
  const sizesDiffer = schoolSize > body + 0.3;
  const groups: { school: string; detail: string[] }[] = [];
  for (const l of lines) {
    const startsSchool = sizesDiffer
      ? l.size > body + 0.3
      : groups.length === 0 || /\)\s*$/.test(groups[groups.length - 1].detail.join(' '));
    if (startsSchool && (sizesDiffer || groups.length === 0 || groups[groups.length - 1].detail.length > 0)) {
      if (groups.length && groups[groups.length - 1].detail.length === 0 && sizesDiffer) {
        groups[groups.length - 1].school += ` ${l.text}`; // school name wrapped
      } else groups.push({ school: l.text, detail: [] });
    } else if (groups.length) groups[groups.length - 1].detail.push(l.text);
    else unmatched.push(l.text);
  }

  for (const g of groups) {
    const x = newEducation({ school: g.school.trim() });
    let detail = g.detail.join(' ').replace(/\s+/g, ' ').trim();
    const paren = /·?\s*\(([^()]*)\)\s*$/.exec(detail);
    if (paren) {
      const range = findDateRange(paren[1]);
      const single = findSingleDate(paren[1]);
      if (range) {
        x.start = range.start;
        x.end = range.current ? '' : range.end;
      } else if (single) x.end = single.date;
      detail = detail.slice(0, paren.index).trim();
    }
    detail = detail.replace(/[·,\s]+$/, '');
    if (detail) {
      const comma = detail.indexOf(', ');
      const degree = comma >= 0 ? detail.slice(0, comma) : detail;
      x.field = comma >= 0 ? detail.slice(comma + 2).trim() : '';
      // "Bachelor of Science - BS" → "Bachelor of Science (BS)"
      x.degree = degree.replace(/^(.+?)\s+-\s+([A-Z][A-Za-z.]{1,8})$/, '$1 ($2)').trim();
    }
    r.education.push(x);
  }
}
