import { findDateRange, findSingleDate, formatRange, formatDate, type FoundDate, type FoundRange } from '../model/dates';
import {
  emptyResume, newCertification, newCustomEntry, newCustomSection, newEducation, newExperience, newLanguage,
  newProject, newSkillGroup,
} from '../model/factories';
import type { Resume } from '../model/resume';
import {
  COMPANY_RE, DEGREE_RE, EMAIL_RE, GPA_RE, LINKEDIN_RE, SCHOOL_RE, TITLE_RE, findPhone, findUrl, isAllCaps,
  isLocation, matchHeading, stripBullet, toTitleCase, type SectionKind,
} from './patterns';
import { bodySize, isBulletLine, mergeWrapped, splitLocationTail, splitParts, wordCount } from './textUtils';
import type { Line } from './types';

export interface ParseOutput {
  resume: Resume;
  unmatched: string[];
}

interface Section {
  kind: SectionKind | 'custom';
  title: string;
  lines: Line[];
}

const PAGE_NUMBER_RE = /^(?:page\s*)?\d{1,2}(?:\s*(?:of|\/)\s*\d{1,2})?$/i;
const DURATION_RE = /\(?\s*(?:\d+\s*(?:years?|yrs?)(?:\s*,?\s*\d+\s*(?:months?|mos?))?|\d+\s*(?:months?|mos?)|less than a year)\s*\)?/gi;

/** Parse the lines of any resume (PDF, DOCX or text) into structured data. */
export function parseResumeLines(input: Line[]): ParseOutput {
  const lines = input
    .map((l) => ({ ...l, text: l.text.replace(/[\u00a0\u2007\u202f]/g, ' ').replace(/[\u200b-\u200d\ufeff]/g, '').trim() }))
    .filter((l) => l.text && !PAGE_NUMBER_RE.test(l.text) && /[\p{L}\p{N}]/u.test(l.text));

  const resume = emptyResume();
  const unmatched: string[] = [];
  const body = bodySize(lines);
  const { header, sections } = splitSections(lines, body);

  parseHeader(header, resume, unmatched, body);

  for (const s of sections) {
    switch (s.kind) {
      case 'summary': {
        const text = mergeWrapped(s.lines).join('\n');
        resume.summary = resume.summary ? `${resume.summary}\n${text}` : text;
        break;
      }
      case 'experience':
        parseExperience(s.lines, resume, unmatched);
        break;
      case 'education':
        parseEducation(s.lines, resume, unmatched);
        break;
      case 'skills':
        parseSkills(s.lines, resume, unmatched);
        break;
      case 'projects':
        parseProjects(s.lines, resume, unmatched);
        break;
      case 'certifications':
        parseCertifications(s.lines, resume);
        break;
      case 'languages':
        parseLanguages(s.lines, resume, unmatched);
        break;
      default:
        parseCustom(s, resume, unmatched);
    }
  }
  return { resume, unmatched };
}

/* ------------------------------------------------------------------ */
/* Sections                                                            */
/* ------------------------------------------------------------------ */

function styleKey(l: Line): string {
  return `${Math.round(l.size * 2) / 2}|${l.bold ? 1 : 0}|${isAllCaps(l.text) ? 1 : 0}|${l.heading}`;
}

function splitSections(lines: Line[], body: number): { header: Line[]; sections: Section[] } {
  const prominent = (l: Line) =>
    l.heading > 0 || isAllCaps(l.text) || l.bold || (body > 0 && l.size > body * 1.08);
  const header: Line[] = [];
  const sections: Section[] = [];
  const knownStyles = new Set<string>();
  let current: Section | null = null;

  for (const line of lines) {
    const raw = line.text.replace(/\t/g, ' ').trim();
    const clean = raw.replace(/[:：]\s*$/, '').trim();
    const hm = matchHeading(clean);
    const short = wordCount(clean) <= 5 && clean.length <= 50;
    if (hm && short && !isBulletLine(line) && (prominent(line) || (hm.strong && wordCount(clean) <= 4))) {
      knownStyles.add(styleKey(line));
      current = { kind: hm.kind, title: toTitleCase(clean), lines: [] };
      sections.push(current);
      continue;
    }
    // "Skills: Python, SQL" — heading and content on one line.
    const inline = /^([A-Za-z][A-Za-z &/-]{2,40})[:：]\s*(.+)$/.exec(raw);
    if (inline && !isBulletLine(line)) {
      const im = matchHeading(inline[1]);
      if (im?.strong && (!current || (current.kind !== 'skills' && current.kind !== im.kind)) &&
        (im.kind === 'skills' || im.kind === 'languages' || im.kind === 'interests' || im.kind === 'summary')) {
        current = { kind: im.kind, title: toTitleCase(inline[1].trim()), lines: [{ ...line, text: inline[2] }] };
        sections.push(current);
        continue;
      }
    }
    // An unknown heading styled exactly like the known ones becomes a custom section.
    if (
      current && knownStyles.size > 0 && short && prominent(line) && (isAllCaps(clean) || line.heading > 0) &&
      !/\d/.test(clean) && !EMAIL_RE.test(clean) && !/[,;]/.test(clean) && knownStyles.has(styleKey(line))
    ) {
      current = { kind: 'custom', title: toTitleCase(clean), lines: [] };
      sections.push(current);
      continue;
    }
    if (current) current.lines.push(line);
    else header.push(line);
  }
  return { header, sections };
}

/* ------------------------------------------------------------------ */
/* Header: name, headline, contact                                     */
/* ------------------------------------------------------------------ */

const LABEL_RE = /^(?:e-?mail|phone|mobile|tel(?:ephone)?|cell|linkedin|github|website|web|portfolio|address|location|contact)\s*:\s*/i;
const NAME_RE = /^[\p{L}][\p{L}.'’ -]{1,60}$/u;

function parseHeader(lines: Line[], r: Resume, unmatched: string[], body: number) {
  const c = r.contact;
  const leftovers: { line: Line; parts: string[] }[] = [];

  for (const line of lines) {
    const rest: string[] = [];
    for (const part0 of splitParts(line.text)) {
      let part = part0.replace(LABEL_RE, '').trim();
      const email = EMAIL_RE.exec(part);
      if (email) {
        if (!c.email) c.email = email[0];
        part = part.replace(email[0], '').trim();
      }
      const li = LINKEDIN_RE.exec(part);
      if (li) {
        if (!c.linkedin) c.linkedin = li[0];
        part = part.replace(li[0], '').trim();
      }
      const phone = findPhone(part);
      if (phone) {
        if (!c.phone) c.phone = phone;
        part = part.replace(phone, '').trim();
      }
      const url = findUrl(part);
      if (url && !/linkedin\.com/i.test(url)) {
        if (!c.website) c.website = url;
        part = part.replace(url, '').trim();
      }
      part = part.replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '');
      if (!part) continue;
      if (!c.location && isLocation(part)) {
        c.location = part;
        continue;
      }
      rest.push(part);
    }
    if (rest.length) leftovers.push({ line, parts: rest });
  }

  // Name: the largest text near the top that looks like a name.
  const candidates = leftovers.slice(0, 4).filter((l) => NAME_RE.test(l.parts[0]) && wordCount(l.parts[0]) <= 5);
  let nameIdx = -1;
  if (candidates.length) {
    const best = body > 0 ? candidates.reduce((a, b) => (b.line.size > a.line.size ? b : a)) : candidates[0];
    nameIdx = leftovers.indexOf(best);
    c.fullName = toTitleCase(best.parts[0]);
    best.parts.shift();
  }

  const remaining: string[] = [];
  leftovers.forEach((l, i) => {
    if (i === nameIdx && l.parts.length === 0) return;
    remaining.push(l.parts.join(' | '));
  });

  const summaryLines: string[] = [];
  for (const text of remaining) {
    if (!c.headline && wordCount(text) <= 14 && !/[.!?]$/.test(text)) {
      c.headline = text;
    } else if (wordCount(text) >= 6) {
      summaryLines.push(text);
    } else {
      unmatched.push(text);
    }
  }
  if (summaryLines.length && !r.summary) r.summary = summaryLines.join(' ');
  else unmatched.push(...summaryLines);
}

/* ------------------------------------------------------------------ */
/* Entries (experience, education, projects, custom)                   */
/* ------------------------------------------------------------------ */

interface Entry {
  header: string[];
  range: FoundRange | null;
  single: FoundDate | null;
  body: Line[];
}

const headerLike = (l: Line) =>
  !isBulletLine(l) && l.text.length <= 120 && !/[.!?]$/.test(l.text.trim()) &&
  wordCount(l.text.replace(/[|•·\t]|\s[–—-]\s/g, ' ')) <= 18;

function findAnchor(line: Line, allowSingle: boolean): { range: FoundRange | null; single: FoundDate | null } | null {
  if (!headerLike(line)) return null;
  const range = findDateRange(line.text);
  if (range) return { range, single: null };
  if (!allowSingle) return null;
  const single = findSingleDate(line.text);
  if (!single) return null;
  // A lone date must stand apart: the whole part, or at the start/end of the line.
  const before = line.text.slice(0, single.index).trim();
  const after = line.text.slice(single.index + single.match.length).trim();
  const apart = !before || !after || /[\t|,–—(-]\s*$/.test(line.text.slice(0, single.index)) || /^\s*[\t|,)]/.test(after);
  return apart ? { range: null, single } : null;
}

function removeDate(text: string, a: { range: FoundRange | null; single: FoundDate | null }): string {
  const m = a.range ?? a.single!;
  const t = text.slice(0, m.index) + ' \t ' + text.slice(m.index + m.match.length);
  return t.replace(DURATION_RE, ' ').replace(/\(\s*\)/g, ' ');
}

function segmentEntries(lines: Line[], allowSingle: boolean, unmatched: string[]): Entry[] {
  const anchors: { i: number; a: { range: FoundRange | null; single: FoundDate | null } }[] = [];
  lines.forEach((l, i) => {
    const a = findAnchor(l, allowSingle);
    if (a) anchors.push({ i, a });
  });
  if (anchors.length === 0) return fallbackEntries(lines);

  const isAnchor = new Set(anchors.map((x) => x.i));
  // Learn how many header lines sit above the date line from the first entry.
  let nb = 0;
  for (let j = anchors[0].i - 1; j >= 0 && nb < 3; j--) {
    if (headerLike(lines[j]) && !isAnchor.has(j)) nb++;
    else break;
  }
  const starts: number[] = anchors.map((x, k) => {
    if (k === 0) return x.i - nb;
    let s = x.i;
    const floor = anchors[k - 1].i;
    while (s - 1 > floor && x.i - (s - 1) <= nb && headerLike(lines[s - 1]) && !isAnchor.has(s - 1)) s--;
    return s;
  });
  for (let j = 0; j < starts[0]; j++) unmatched.push(lines[j].text.replace(/\t/g, ' '));

  return anchors.map((x, k) => {
    const end = k + 1 < anchors.length ? starts[k + 1] : lines.length;
    let afterEnd = x.i + 1;
    while (afterEnd < end && afterEnd - x.i <= 2 && headerLike(lines[afterEnd]) && !isAnchor.has(afterEnd)) {
      // Don't take a line that looks like the start of the description.
      if (afterEnd + 1 < end && !isBulletLine(lines[afterEnd + 1]) && !headerLike(lines[afterEnd + 1]) && afterEnd > x.i + 1) break;
      afterEnd++;
    }
    const header: string[] = [];
    for (let j = starts[k]; j < x.i; j++) header.push(lines[j].text);
    header.push(removeDate(lines[x.i].text, x.a));
    for (let j = x.i + 1; j < afterEnd; j++) header.push(lines[j].text);
    return { header, range: x.a.range, single: x.a.single, body: lines.slice(afterEnd, end) };
  });
}

/** No dates: a block of short non-bullet lines starts an entry, the lines after it are its body. */
function fallbackEntries(lines: Line[]): Entry[] {
  if (!lines.some(isBulletLine)) {
    return lines.length ? [{ header: [], range: null, single: null, body: lines }] : [];
  }
  const entries: Entry[] = [];
  let cur: Entry | null = null;
  let inBody = true;
  for (const l of lines) {
    if (!isBulletLine(l) && headerLike(l) && (inBody || (cur && cur.header.length < 2 && cur.body.length === 0))) {
      if (inBody || !cur) {
        cur = { header: [], range: null, single: null, body: [] };
        entries.push(cur);
      }
      cur.header.push(l.text);
      inBody = false;
    } else {
      if (!cur) {
        cur = { header: [], range: null, single: null, body: [] };
        entries.push(cur);
      }
      cur.body.push(l);
      inBody = isBulletLine(l) || !headerLike(l);
    }
  }
  return entries;
}

type Kind = 'title' | 'company' | 'location' | 'unknown';

function classifyPart(p: string): Kind {
  if (isLocation(p)) return 'location';
  const t = TITLE_RE.test(p);
  const co = COMPANY_RE.test(p);
  if (t && !co) return 'title';
  if (co && !t) return 'company';
  if (t && co) {
    // "Google Developer Group" ends with a company word; "Manager, Bank Operations" doesn't start with one.
    const words = p.split(/\s+/);
    return COMPANY_RE.test(words[words.length - 1]) ? 'company' : 'title';
  }
  return 'unknown';
}

/** Break header parts down further: "Engineer at Acme", "Acme Corp, Austin, TX", "Engineer, Acme". */
function expandParts(parts: string[]): { v: string; k: Kind }[] {
  const out: { v: string; k: Kind }[] = [];
  const push = (v: string, k?: Kind) => {
    v = v.replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '').trim();
    if (v) out.push({ v, k: k ?? classifyPart(v) });
  };
  for (let p of parts) {
    const at = /^(.+?)\s+(?:at|@)\s+(.+)$/i.exec(p);
    if (at && TITLE_RE.test(at[1])) {
      push(at[1], 'title');
      p = at[2];
    }
    const tail = splitLocationTail(p);
    if (tail) {
      p = tail.head;
    }
    if (!isLocation(p)) {
      const comma = /^(.+?),\s+(.+)$/.exec(p);
      if (comma) {
        const [l, r] = [comma[1], comma[2]];
        const lk = classifyPart(l);
        const rk = classifyPart(r);
        if ((lk === 'title' && rk !== 'title' && !/^(?:inc|llc|ltd|corp|co)\.?$/i.test(r)) || (lk === 'company' && rk === 'title')) {
          push(l, lk);
          push(r, rk === 'unknown' ? (lk === 'title' ? 'company' : 'title') : rk);
          if (tail) push(tail.location, 'location');
          continue;
        }
      }
    }
    push(p);
    if (tail) push(tail.location, 'location');
  }
  return out;
}

function parseExperience(lines: Line[], r: Resume, unmatched: string[]) {
  for (const e of segmentEntries(lines, false, unmatched)) {
    const parts = expandParts(e.header.flatMap(splitParts));
    const x = newExperience();
    let titleGuess = false;
    let companyGuess = false;
    const extras: string[] = [];
    for (const { v, k } of parts) {
      if (k === 'title' && !x.title) x.title = v;
      else if (k === 'company' && !x.company) x.company = v;
      else if (k === 'location' && !x.location) x.location = v;
      else if (k !== 'location') extras.push(v);
      else unmatched.push(v);
    }
    for (const v of extras) {
      if (!x.title) [x.title, titleGuess] = [v, true];
      else if (!x.company) [x.company, companyGuess] = [v, true];
      else unmatched.push(v);
    }
    if (e.range) {
      x.start = e.range.start;
      x.end = e.range.end;
      x.current = e.range.current;
    }
    x.bullets = mergeWrapped(e.body);
    if (!x.title && !x.company && x.bullets.length === 0) continue;
    const p = `experience.${x.id}`;
    if (!x.title || (titleGuess && companyGuess)) r.importFlags[`${p}.title`] = true;
    if (!x.company || (titleGuess && companyGuess)) r.importFlags[`${p}.company`] = true;
    if (!x.start) r.importFlags[`${p}.start`] = true;
    r.experience.push(x);
  }
}

function splitDegree(text: string): { degree: string; field: string } {
  let m = /^(.+?)\s+in\s+(.+)$/i.exec(text);
  if (m && DEGREE_RE.test(m[1])) return { degree: m[1].trim(), field: m[2].trim() };
  m = /^(.+?),\s*(.+)$/.exec(text);
  if (m && DEGREE_RE.test(m[1]) && !DEGREE_RE.test(m[2])) return { degree: m[1].trim(), field: m[2].trim() };
  m = /^((?:B|M)\.?\s?(?:S|A|Sc|Eng|Tech|Com)\.?|MBA|M\.B\.A\.|Ph\.?\s?D\.?|BBA)\s+(?:of\s+|in\s+)?(.+)$/.exec(text);
  if (m) return { degree: m[1].trim(), field: m[2].trim() };
  return { degree: text.trim(), field: '' };
}

function parseEducation(lines: Line[], r: Resume, unmatched: string[]) {
  for (const e of segmentEntries(lines, true, unmatched)) {
    const x = newEducation();
    const unknown: string[] = [];
    const headerParts: string[] = [];
    for (const raw of e.header.flatMap(splitParts)) {
      const tail = splitLocationTail(raw);
      const part = tail ? tail.head : raw;
      // "B.S. in Statistics, University of Illinois": split the school off the degree.
      if (SCHOOL_RE.test(part) && DEGREE_RE.test(part.replace(SCHOOL_RE, '')) && part.includes(',')) {
        const segs = part.split(/,\s+/);
        const school = segs.filter((x) => SCHOOL_RE.test(x));
        const rest = segs.filter((x) => !SCHOOL_RE.test(x));
        headerParts.push(rest.join(', '), school.join(', '));
      } else headerParts.push(part);
      if (tail) headerParts.push(tail.location);
    }
    for (let p of headerParts) {
      const gpa = GPA_RE.exec(p);
      if (gpa) {
        x.gpa = gpa[1];
        p = p.replace(gpa[0], '').replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '');
        if (!p) continue;
      }
      if (!x.location && isLocation(p)) x.location = p;
      else if (!x.school && SCHOOL_RE.test(p) && !DEGREE_RE.test(p.replace(SCHOOL_RE, ''))) x.school = p;
      else if (!x.degree && DEGREE_RE.test(p)) Object.assign(x, splitDegree(p));
      else unknown.push(p);
    }
    for (const v of unknown) {
      if (!x.school) x.school = v;
      else if (x.degree && !x.field) x.field = v;
      else if (!x.degree) Object.assign(x, splitDegree(v));
      else unmatched.push(v);
    }
    if (e.range) {
      x.start = e.range.start;
      x.end = e.range.current ? '' : e.range.end;
    } else if (e.single) {
      x.end = e.single.date;
    }
    const details: string[] = [];
    for (const d of mergeWrapped(e.body)) {
      const gpa = GPA_RE.exec(d);
      if (gpa && !x.gpa) {
        x.gpa = gpa[1];
        const rest = d.replace(gpa[0], '').replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '');
        if (rest) details.push(rest);
      } else details.push(d);
    }
    x.details = details;
    if (!x.school && !x.degree && details.length === 0) continue;
    if (!x.school) r.importFlags[`education.${x.id}.school`] = true;
    r.education.push(x);
  }
}

function parseSkills(lines: Line[], r: Resume, unmatched: string[]) {
  const general = newSkillGroup();
  // Join wrapped lines first, so a skill split across two lines is restored.
  for (const text of mergeWrapped(lines)) {
    const cat = /^([^:]{2,40}):\s*(.+)$/.exec(text);
    const items = splitItems(cat ? cat[2] : text);
    const good = items.filter((s) => s.length <= 60);
    unmatched.push(...items.filter((s) => s.length > 60));
    if (cat && good.length) r.skills.push(newSkillGroup({ category: cat[1].trim(), items: good }));
    else general.items.push(...good);
  }
  if (general.items.length) r.skills.unshift(general);
}

function splitItems(text: string): string[] {
  return text
    .split(/\s*[,;|•·▪●]\s*|\t+/)
    .map((s) => stripBullet(s).replace(/\.$/, '').trim())
    .filter(Boolean);
}

function parseProjects(lines: Line[], r: Resume, unmatched: string[]) {
  for (const e of segmentEntries(lines, true, unmatched)) {
    const x = newProject();
    const extra: string[] = [];
    for (let p of e.header.flatMap(splitParts)) {
      const url = findUrl(p);
      if (url && !x.link) {
        x.link = url;
        p = p.replace(url, '').replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '');
      }
      if (!p) continue;
      if (!x.name) x.name = p;
      else extra.push(p);
    }
    if (e.range) {
      x.start = e.range.start;
      x.end = e.range.current ? '' : e.range.end;
    } else if (e.single) {
      x.end = e.single.date;
    }
    x.bullets = [...(extra.length ? [extra.join(' | ')] : []), ...mergeWrapped(e.body)];
    if (!x.name && x.bullets.length === 0) continue;
    if (!x.name) r.importFlags[`projects.${x.id}.name`] = true;
    r.projects.push(x);
  }
}

function parseCertifications(lines: Line[], r: Resume) {
  for (let text of mergeWrapped(lines)) {
    const c = newCertification();
    const d = findLastSingleDate(text);
    if (d) {
      c.date = d.date;
      text = (text.slice(0, d.index) + text.slice(d.index + d.match.length))
        .replace(/\b(?:issued|earned|obtained|completed|expires?|valid until)\b\s*/gi, '')
        .replace(/\(\s*\)/g, '');
    }
    text = text.replace(/^[\s,;:|–—-]+|[\s,;:|–—(-]+$/g, '').trim();
    const issuerLabel = /^(.+?)\s*(?:[,–—|-]\s*)?(?:issued by|issuer:|by)\s+(.+)$/i.exec(text);
    if (issuerLabel) {
      c.name = issuerLabel[1].trim();
      c.issuer = issuerLabel[2].trim();
    } else {
      const sep = [' — ', ' | ', ' – ', ', ', ' - '].find((s) => text.includes(s));
      if (sep) {
        const i = text.indexOf(sep);
        c.name = text.slice(0, i).trim();
        c.issuer = text.slice(i + sep.length).replace(/^[\s,;:|–—-]+|[\s,;:|–—-]+$/g, '').trim();
      } else {
        c.name = text;
      }
    }
    if (c.name || c.issuer) r.certifications.push(c);
  }
}

function findLastSingleDate(text: string): FoundDate | null {
  let last: FoundDate | null = null;
  let offset = 0;
  for (;;) {
    const d = findSingleDate(text.slice(offset));
    if (!d) break;
    last = { ...d, index: d.index + offset };
    offset = last.index + d.match.length;
  }
  return last;
}

function parseLanguages(lines: Line[], r: Resume, unmatched: string[]) {
  const text = mergeWrapped(lines).join(', ');
  // Split on separators that are outside parentheses.
  const items: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(') depth++;
    if (ch === ')') depth = Math.max(0, depth - 1);
    if (depth === 0 && /[,;|•·\t]/.test(ch)) {
      items.push(cur);
      cur = '';
    } else cur += ch;
  }
  items.push(cur);
  for (const raw of items.map((s) => stripBullet(s).trim()).filter(Boolean)) {
    const m = /^([\p{L} ]{2,30}?)\s*(?:\((.+)\)|[:–—-]\s*(.+))$/u.exec(raw);
    if (m) r.languages.push(newLanguage({ name: m[1].trim(), proficiency: (m[2] ?? m[3]).trim() }));
    else if (wordCount(raw) <= 3) r.languages.push(newLanguage({ name: raw }));
    else unmatched.push(raw);
  }
}

function parseCustom(s: Section, r: Resume, unmatched: string[]) {
  const section = newCustomSection({ title: s.title });
  for (const e of segmentEntries(s.lines, true, unmatched)) {
    const parts = e.header.flatMap(splitParts);
    const dates = e.range
      ? formatRange(e.range.start, e.range.end, e.range.current)
      : e.single
        ? formatDate(e.single.date)
        : '';
    const bullets = mergeWrapped(e.body);
    if (!parts.length && !bullets.length) continue;
    section.entries.push(
      newCustomEntry({ heading: parts[0] ?? '', subheading: parts.slice(1).join(' | '), dates, bullets }),
    );
  }
  if (section.entries.length) {
    r.custom.push(section);
    r.settings.sectionOrder.push(`custom:${section.id}`);
  }
}
