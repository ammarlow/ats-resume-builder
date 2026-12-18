import { dateValue } from '../model/dates';
import type { Resume, SectionId } from '../model/resume';
import { matchHeading } from '../import/patterns';
import { unsupportedChars } from '../pdf/sanitize';
import { findPlaceholders } from '../model/placeholders';
import { checkBullets, MAX_BULLET, START_ISSUES } from './bullets';

export type Severity = 'error' | 'warning' | 'tip';

export interface Target {
  section: SectionId | 'contact';
  path?: string;
}

export interface Check {
  id: string;
  severity: Severity;
  passed: boolean;
  title: string;
  /** Why it matters / how to fix. */
  detail: string;
  target?: Target;
}

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const FIRST_PERSON = /\b(I|me|my|mine|myself)\b/;

const t = (s: string) => (s ?? '').trim();
const words = (s: string) => t(s).split(/\s+/).filter(Boolean).length;
const bulletsOf = (list: string[]) => list.map(t).filter(Boolean);

/** Deterministic ATS checks. Each rule is one check that passes or fails. */
export function runChecks(r: Resume, pageCount: number): Check[] {
  const checks: Check[] = [];
  const add = (c: Check) => checks.push(c);
  const c = r.contact;
  const hidden = new Set(r.settings.hiddenSections);

  add({
    id: 'name', severity: 'error', passed: !!t(c.fullName),
    title: 'Add your full name',
    detail: 'ATS software files your resume under the name at the top.',
    target: { section: 'contact', path: 'contact.fullName' },
  });
  add({
    id: 'email', severity: 'error', passed: EMAIL_OK.test(t(c.email)),
    title: t(c.email) ? 'Check your email address' : 'Add an email address',
    detail: t(c.email) ? `"${t(c.email)}" doesn't look like a valid email.` : 'Recruiters and ATS need a way to contact you.',
    target: { section: 'contact', path: 'contact.email' },
  });
  add({
    id: 'phone', severity: 'warning', passed: !!t(c.phone),
    title: 'Add a phone number',
    detail: 'Most application systems expect a phone number in the contact details.',
    target: { section: 'contact', path: 'contact.phone' },
  });
  add({
    id: 'location', severity: 'tip', passed: !!t(c.location),
    title: 'Add your location',
    detail: 'City and state or country is enough. Many ATS filter candidates by location.',
    target: { section: 'contact', path: 'contact.location' },
  });
  add({
    id: 'linkedin', severity: 'tip', passed: !!t(c.linkedin),
    title: 'Add your LinkedIn URL',
    detail: 'Recruiters often check it, and some ATS link it to your profile.',
    target: { section: 'contact', path: 'contact.linkedin' },
  });

  const jobs = r.experience.filter((e) => t(e.title) || t(e.company));
  const schools = r.education.filter((e) => t(e.school) || t(e.degree));
  add({
    id: 'has-history', severity: 'error',
    passed: (jobs.length > 0 && !hidden.has('experience')) || (schools.length > 0 && !hidden.has('education')),
    title: 'Add work experience or education',
    detail: 'A resume needs at least one of these sections to be read correctly.',
    target: { section: 'experience' },
  });

  const skillCount = r.skills.reduce((n, g) => n + g.items.filter((s) => t(s)).length, 0);
  add({
    id: 'skills', severity: 'warning', passed: skillCount > 0 && !hidden.has('skills'),
    title: 'Add a Skills section',
    detail: 'ATS match keywords from the job posting against your skills. List the tools and abilities you have.',
    target: { section: 'skills' },
  });

  const missing = jobs.find((e) => !t(e.title) || !t(e.company) || !e.start);
  add({
    id: 'job-fields', severity: 'error', passed: !missing,
    title: 'Complete every job: title, company and start date',
    detail: missing
      ? `"${t(missing.title) || t(missing.company)}" is missing ${[!t(missing.title) && 'a title', !t(missing.company) && 'a company', !missing.start && 'a start date'].filter(Boolean).join(', ')}.`
      : 'ATS need these three fields to build your work history.',
    target: missing
      ? { section: 'experience', path: `experience.${missing.id}.${!t(missing.title) ? 'title' : !t(missing.company) ? 'company' : 'start'}` }
      : { section: 'experience' },
  });

  const badDates = [...jobs, ...schools].find((e) => e.start && e.end && dateValue(e.end) < dateValue(e.start));
  add({
    id: 'date-order', severity: 'error', passed: !badDates,
    title: 'Fix an end date that comes before its start date',
    detail: badDates ? `Check the dates of "${'title' in badDates ? t(badDates.title) : t(badDates.school)}".` : '',
    target: badDates
      ? { section: 'title' in badDates ? 'experience' : 'education', path: `${'title' in badDates ? 'experience' : 'education'}.${badDates.id}.end` }
      : undefined,
  });

  const sortKey = (e: Resume['experience'][number]) => (e.current ? Number.MAX_SAFE_INTEGER : dateValue(e.end) || dateValue(e.start));
  const dated = jobs.filter((e) => e.start);
  const outOfOrder = dated.findIndex((e, i) => i > 0 && sortKey(e) > sortKey(dated[i - 1]));
  add({
    id: 'reverse-chrono', severity: 'warning', passed: outOfOrder < 0,
    title: 'List jobs newest first',
    detail: outOfOrder >= 0
      ? `Move "${t(dated[outOfOrder].title)}" up. Reverse-chronological order is what ATS and recruiters expect.`
      : 'Reverse-chronological order is what ATS and recruiters expect.',
    target: outOfOrder >= 0 ? { section: 'experience', path: `experience.${dated[outOfOrder].id}.title` } : undefined,
  });

  const noBullets = jobs.find((e) => bulletsOf(e.bullets).length === 0);
  add({
    id: 'job-bullets', severity: 'warning', passed: !noBullets,
    title: 'Describe what you did in each job',
    detail: noBullets
      ? `"${t(noBullets.title) || t(noBullets.company)}" has no bullet points. Add 2 to 5 achievements with numbers where you can.`
      : '',
    target: noBullets ? { section: 'experience', path: `experience.${noBullets.id}.bullets` } : undefined,
  });

  const allBullets: { text: string; section: SectionId; path: string }[] = [
    ...r.experience.flatMap((e) => bulletsOf(e.bullets).map((b) => ({ text: b, section: 'experience' as SectionId, path: `experience.${e.id}.bullets` }))),
    ...r.projects.flatMap((p) => bulletsOf(p.bullets).map((b) => ({ text: b, section: 'projects' as SectionId, path: `projects.${p.id}.bullets` }))),
  ];
  const long = allBullets.find((b) => b.text.length > MAX_BULLET);
  add({
    id: 'bullet-length', severity: 'tip', passed: !long,
    title: 'Shorten long bullet points',
    detail: long ? `One bullet is ${long.text.length} characters long. Keep bullets to 1 or 2 lines (under ${MAX_BULLET} characters).` : '',
    target: long ? { section: long.section, path: long.path } : undefined,
  });

  // Bullet strength, for jobs only: project bullets often describe the project instead.
  const jobReports = hidden.has('experience')
    ? []
    : jobs.flatMap((e) => checkBullets(e.bullets, { current: e.current, requireVerb: true }).map((rep) => ({ rep, job: e })));
  const weak = jobReports.filter(({ rep }) => rep.issues.some((i) => START_ISSUES.includes(i.id)));
  const snippet = (text: string) => (text.length > 50 ? `${text.slice(0, 48).trimEnd()}…` : text);
  add({
    id: 'bullet-verbs', severity: 'tip', passed: weak.length === 0,
    title: 'Start bullets with action verbs',
    detail: weak.length
      ? `${weak.length === 1 ? 'One bullet' : `${weak.length} bullets`} could start stronger, like “${snippet(weak[0].rep.text)}”. The Bullet check under each job shows how.`
      : '',
    target: weak.length ? { section: 'experience', path: `experience.${weak[0].job.id}.bullets` } : undefined,
  });

  const numbered = jobReports.filter(({ rep }) => rep.hasNumber).length;
  const firstPlain = jobReports.find(({ rep }) => !rep.hasNumber);
  add({
    id: 'bullet-numbers', severity: 'tip', passed: jobReports.length < 2 || numbered * 2 >= jobReports.length,
    title: 'Show results with numbers',
    detail: `${numbered} of ${jobReports.length} job bullets have a number. Numbers make results easy to spot: aim for at least half (how many, how much, how fast).`,
    target: firstPlain ? { section: 'experience', path: `experience.${firstPlain.job.id}.bullets` } : undefined,
  });

  const fp = [{ text: r.summary, section: 'summary' as SectionId, path: 'summary' }, ...allBullets].find((b) => FIRST_PERSON.test(b.text));
  add({
    id: 'first-person', severity: 'tip', passed: !fp,
    title: 'Avoid “I” and “my”',
    detail: 'Resumes are usually written without pronouns: "Led a team of 5", not "I led a team of 5".',
    target: fp ? { section: fp.section, path: fp.path } : undefined,
  });

  // Numbers AI suggested in "quotes" are guesses until the person replaces them.
  const quotable = [
    { text: r.contact.headline, section: 'contact' as const, path: 'contact.headline' },
    { text: r.summary, section: 'summary' as SectionId, path: 'summary' },
    ...allBullets,
    ...r.education.flatMap((e) => e.details.map((d) => ({ text: d, section: 'education' as SectionId, path: `education.${e.id}.details` }))),
    ...r.custom.flatMap((s) => s.entries.flatMap((e) => e.bullets.map((b) => ({ text: b, section: `custom:${s.id}` as SectionId, path: `custom.${s.id}.${e.id}.bullets` })))),
  ].map((x) => ({ ...x, found: findPlaceholders(x.text ?? '') }));
  const guesses = quotable.flatMap((x) => x.found);
  const firstGuess = quotable.find((x) => x.found.length);
  add({
    id: 'placeholders', severity: 'error', passed: guesses.length === 0,
    title: 'Replace the numbers in quotes',
    detail: guesses.length
      ? `${guesses.length === 1 ? 'One number is' : `${guesses.length} numbers are`} still a best guess, like “${guesses[0]}”. Change ${guesses.length === 1 ? 'it' : 'each'} to your real figure and remove the quotes.`
      : 'Numbers suggested by AI are shown in quotes until you replace them with your real figures.',
    target: firstGuess ? { section: firstGuess.section, path: firstGuess.path } : undefined,
  });

  const sw = words(r.summary);
  add({
    id: 'summary-length', severity: 'warning', passed: sw <= 80,
    title: 'Keep the summary short',
    detail: `Your summary is ${sw} words. Aim for 2 to 4 sentences (under 80 words).`,
    target: { section: 'summary', path: 'summary' },
  });

  add({
    id: 'pages', severity: 'warning', passed: pageCount <= 2,
    title: 'Keep the resume to 1–2 pages',
    detail: `It's ${pageCount} pages now. Try the Compact template, smaller text, or trimming older roles.`,
  });

  const allText = collectText(r);
  const odd = unsupportedChars(allText);
  add({
    id: 'characters', severity: 'warning', passed: odd.length === 0,
    title: 'Remove emoji and special symbols',
    detail: `These characters can't be read reliably and will be left out of the PDF: ${odd.slice(0, 8).join(' ')}`,
  });

  const oddHeading = r.custom.find((s) => t(s.title) && !matchHeading(s.title));
  add({
    id: 'headings', severity: 'tip', passed: !oddHeading,
    title: 'Use standard section headings',
    detail: oddHeading
      ? `ATS may not recognize "${t(oddHeading.title)}". Common headings are Awards, Volunteer Experience, Publications or Activities.`
      : '',
    target: oddHeading ? { section: `custom:${oddHeading.id}`, path: `custom.${oddHeading.id}.title` } : undefined,
  });

  const flagged = Object.keys(r.importFlags);
  add({
    id: 'review-import', severity: 'warning', passed: flagged.length === 0,
    title: 'Review imported fields',
    detail: `${flagged.length} field${flagged.length === 1 ? '' : 's'} from your import may be wrong. They're highlighted in yellow.`,
    target: flagged.length ? targetForPath(flagged[0]) : undefined,
  });

  return checks;
}

function targetForPath(path: string): Target {
  const [head, id] = path.split('.');
  if (head === 'contact') return { section: 'contact', path };
  if (head === 'custom') return { section: `custom:${id}`, path };
  return { section: head as SectionId, path };
}

function collectText(r: Resume): string {
  const parts: string[] = [...Object.values(r.contact), r.summary];
  r.experience.forEach((e) => parts.push(e.title, e.company, e.location, ...e.bullets));
  r.education.forEach((e) => parts.push(e.school, e.degree, e.field, e.location, e.gpa, ...e.details));
  r.skills.forEach((g) => parts.push(g.category, ...g.items));
  r.projects.forEach((p) => parts.push(p.name, p.link, ...p.bullets));
  r.certifications.forEach((c) => parts.push(c.name, c.issuer));
  r.languages.forEach((l) => parts.push(l.name, l.proficiency));
  r.custom.forEach((s) => {
    parts.push(s.title);
    s.entries.forEach((e) => parts.push(e.heading, e.subheading, e.dates, ...e.bullets));
  });
  return parts.join('\n');
}
