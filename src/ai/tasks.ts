/**
 * The AI features. Each builds a prompt, calls the provider, and checks the
 * answer's shape before anything reaches the resume. Numbers the person didn't
 * give come back in double quotes, so they are easy to spot and replace.
 */
import { dateValue, formatRange, parseDate } from '../model/dates';
import {
  emptyResume,
  newCertification,
  newCustomEntry,
  newCustomSection,
  newEducation,
  newExperience,
  newLanguage,
  newProject,
  newSkillGroup,
} from '../model/factories';
import type { Experience, Project, Resume } from '../model/resume';
import type { AnswerFeedback, InterviewQuestion, QuestionGroup } from '../model/interview';
import { AiError, complete, type AiConfig } from './providers';

export interface TaskOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

const FORMAT_ERROR = 'The AI sent back something this app couldn’t use. Try again, or choose a different model in AI settings.';

/** Pull the JSON object out of a model's answer (handles ``` fences and <think> blocks). */
export function parseJsonObject(text: string): Record<string, unknown> {
  let t = text.replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const v: unknown = JSON.parse(t.slice(start, end + 1));
      if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
    } catch {
      /* fall through */
    }
  }
  throw new AiError(FORMAT_ERROR, 'format');
}

/** One clean line of plain text: no markdown, bullets or stray whitespace. */
export function cleanText(v: unknown): string {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  return String(v)
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/__(.+?)__/g, '$1')
    .replace(/^\s*(?:[-*•▪◦●·]|\d+[.)])\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const cleanList = (v: unknown): string[] => (Array.isArray(v) ? v.map(cleanText).filter(Boolean) : []);
const arr = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v) ? v.filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x)) : [];
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Accepts "2021-03", "2021", "Mar 2021", "03/2021"; anything else becomes "". */
export function cleanDate(v: unknown): string {
  const s = cleanText(v);
  if (!s) return '';
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(s) || /^\d{4}$/.test(s)) return s;
  const m = s.match(/^(\d{4})-(\d{1,2})(?:-\d{1,2})?$/);
  if (m && Number(m[2]) >= 1 && Number(m[2]) <= 12) return `${m[1]}-${m[2].padStart(2, '0')}`;
  return parseDate(s);
}

/** Lets the AI suggest a number, marked as a guess the person replaces later. */
export const PLACEHOLDER_RULE =
  'Numbers make a resume stronger. Where a result would be clearer with a number the person did not give (a percentage, amount of money, number of users or customers, team size or time saved), add a realistic, modest estimate in double quotes, for example Cut report preparation time by "30%" or Trained "12" new hires. The quotes show the person which numbers to replace with their real figures. Write numbers the person did give exactly as given, without quotes, and use double quotes for nothing else.';

const RULES = [
  'Never invent employers, job titles, dates, tools, certifications, degrees or responsibilities: describe only the work in the input.',
  PLACEHOLDER_RULE,
  'Write in the same language as the input.',
  'Do not use first-person pronouns (I, me, my, we, our).',
  'Plain text only: no markdown, emoji or decorative symbols.',
].map((r) => `- ${r}`).join('\n');

const EDITOR_SYSTEM =
  'You are a careful resume editor. You make resumes clear, specific and easy for applicant tracking systems (ATS) and recruiters to read, without adding anything that is not true. Respond with only a JSON object, with no text before or after it.';

const MAX_JOB_CHARS = 12_000;
const MAX_IMPORT_CHARS = 40_000;

function jobBlock(job: string | undefined): string {
  const j = job?.trim();
  if (!j) return '';
  return `\nTarget job posting (use its wording only where it truthfully describes this person's work):\n"""\n${j.slice(0, MAX_JOB_CHARS)}\n"""\n`;
}

/** A labeled entry in the resume text, e.g. "E2" → the second job. */
export interface EntryRef {
  section: 'experience' | 'projects' | 'education';
  id: string;
}

/**
 * The parts of the resume the writing features need. Contact details
 * (name, email, phone, address, links) are never sent. With `refs`, jobs,
 * schools and projects are labeled [E1], [S1], [P1] so an answer can point
 * at them, and the labels are recorded in the map.
 */
export function resumeContext(r: Resume, refs?: Map<string, EntryRef>): string {
  const out: string[] = [];
  const tag = (prefix: string, section: EntryRef['section'], id: string) => {
    if (!refs) return '';
    const n = [...refs.values()].filter((x) => x.section === section).length + 1;
    refs.set(`${prefix}${n}`, { section, id });
    return `[${prefix}${n}] `;
  };
  if (r.contact.headline) out.push(`Headline: ${r.contact.headline}`);
  if (r.summary.trim()) out.push(`Current summary: ${r.summary.trim()}`);
  const jobs = r.experience.filter((e) => e.title || e.company);
  if (jobs.length) {
    out.push('Work experience:');
    for (const e of jobs) {
      const dates = formatRange(e.start, e.end, e.current);
      out.push(`- ${tag('E', 'experience', e.id)}${[e.title, e.company].filter(Boolean).join(' at ')}${dates ? ` (${dates})` : ''}`);
      for (const b of e.bullets.filter((x) => x.trim())) out.push(`  • ${b.trim()}`);
    }
  }
  const schools = r.education.filter((e) => e.school || e.degree);
  if (schools.length) {
    out.push('Education:');
    for (const e of schools) {
      const dates = formatRange(e.start, e.end, false);
      out.push(`- ${tag('S', 'education', e.id)}${[[e.degree, e.field].filter(Boolean).join(', '), e.school].filter(Boolean).join(' – ')}${dates ? ` (${dates})` : ''}`);
      for (const d of e.details.filter((x) => x.trim())) out.push(`  • ${d.trim()}`);
    }
  }
  const skills = r.skills.flatMap((g) => g.items).filter(Boolean);
  if (skills.length) out.push(`Skills: ${skills.join(', ')}`);
  const projects = r.projects.filter((p) => p.name);
  if (projects.length) {
    out.push('Projects:');
    for (const p of projects) {
      out.push(`- ${tag('P', 'projects', p.id)}${p.name}`);
      for (const b of p.bullets.filter((x) => x.trim())) out.push(`  • ${b.trim()}`);
    }
  }
  const certs = r.certifications.filter((c) => c.name);
  if (certs.length) out.push(`Certifications: ${certs.map((c) => [c.name, c.issuer].filter(Boolean).join(' – ')).join('; ')}`);
  const langs = r.languages.filter((l) => l.name);
  if (langs.length) out.push(`Languages: ${langs.map((l) => [l.name, l.proficiency].filter(Boolean).join(' – ')).join('; ')}`);
  for (const c of r.custom) {
    const entries = c.entries.filter((e) => e.heading || e.bullets.some((b) => b.trim()));
    if (!entries.length) continue;
    out.push(`${c.title || 'Other'}:`);
    for (const e of entries) {
      out.push(`- ${[e.heading, e.subheading].filter(Boolean).join(', ')}`);
      for (const b of e.bullets.filter((x) => x.trim())) out.push(`  • ${b.trim()}`);
    }
  }
  return out.join('\n');
}

/* ------------------------------------------------------------------ */
/* Follow-up questions (shared by bullets and summary)                 */
/* ------------------------------------------------------------------ */

export interface AiQuestion {
  question: string;
  /** An example answer shown as a placeholder, e.g. "e.g. about 2,000 users in 6 months". */
  hint: string;
}

export interface QuestionAnswer {
  question: string;
  answer: string;
  /** True when the answer is the suggested example, accepted as it was. */
  suggested?: boolean;
}

/** The example answer inside a hint: "e.g. about 2,000 users" → "about 2,000 users". */
export function exampleAnswer(hint: string): string {
  return hint
    .trim()
    .replace(/^(?:e\.?\s?g\.?|for example|example)(?=[\s:,])[:,]?\s*/i, '')
    .trim();
}

function questionsFrom(data: Record<string, unknown>): AiQuestion[] {
  const list = Array.isArray(data.questions) ? data.questions : [];
  return list
    .map((q) =>
      typeof q === 'string'
        ? { question: cleanText(q), hint: '' }
        : { question: cleanText(obj(q).question), hint: cleanText(obj(q).hint) },
    )
    .filter((q) => q.question);
}

function parseQuestions(text: string): AiQuestion[] {
  const out = questionsFrom(parseJsonObject(text));
  if (!out.length) throw new AiError(FORMAT_ERROR, 'format');
  return out.slice(0, 6);
}

const SUGGESTED_NOTE = ' (the suggested example, accepted as it was: treat its numbers as estimates and put them in double quotes)';

function qaLine(x: QuestionAnswer): string {
  const a = x.answer.trim();
  return `Q: ${x.question.trim()}\nA${a && x.suggested ? SUGGESTED_NOTE : ''}: ${a || '(skipped)'}`;
}

/** Only the questions the person actually answered. */
function answeredBlock(qa: QuestionAnswer[]): string {
  const answered = qa.filter((x) => x.answer.trim());
  if (!answered.length) return '';
  return ['The person answered these follow-up questions:', ...answered.map(qaLine)].join('\n');
}

/** Every question asked so far, skipped ones included, so none is asked twice. */
function conversationBlock(qa: QuestionAnswer[]): string {
  if (!qa.length) return '';
  return ["Questions asked so far, with the person's answers:", ...qa.map(qaLine)].join('\n');
}

/** Rounds of questions before the AI must write: the first round, then up to two follow-ups. */
export const MAX_QUESTION_ROUNDS = 3;

/** After the person answers: ask a few more questions, or write. */
export type NextStep<T> = { kind: 'ask'; questions: AiQuestion[] } | { kind: 'write'; result: T };

const FOLLOW_UP_RULES = [
  '- Ask 1 to 3 more questions when an answer is vague or incomplete (for example "a lot", "some users" or "made it better"), when two answers disagree, or when one more detail would turn an answer into a much stronger point.',
  '- Never ask again about anything already asked, including skipped questions: skipping means the person does not know or prefers not to say.',
  '- Otherwise, stop asking and write.',
].join('\n');

const sameQuestion = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Follow-up questions that were not asked before, at most 3. */
function freshQuestions(data: Record<string, unknown>, qa: QuestionAnswer[]): AiQuestion[] {
  const asked = new Set(qa.map((x) => sameQuestion(x.question)));
  return questionsFrom(data).filter((q) => !asked.has(sameQuestion(q.question))).slice(0, 3);
}

function notesBlock(notes: string, empty: string): string {
  const lines = notes.split('\n').map((l) => l.trim()).filter(Boolean);
  return lines.length ? lines.map((l) => `- ${l}`).join('\n') : empty;
}

const QUESTION_STYLE = [
  'Good questions ask for facts only the person knows: measurable results (money or time saved, revenue, growth, percentages), scale (users, customers, team size, budget), tools and technologies, their own role, and who benefited.',
  'Make every question specific to what the person wrote. For example, for "Developed a finance tracker mobile app" ask "How many people used the app?" or "Did it save the company money or time? About how much?", not "What did you do?".',
  'Do not ask about things the input already answers. Keep each question short and easy to answer.',
  'For each question, give a hint: a short, realistic example answer that fits this person\'s situation, starting with "e.g.". The person can accept a hint with one key press, so make it specific and plausible rather than generic.',
  'Write in the same language as the input.',
].map((r) => `- ${r}`).join('\n');

/* ------------------------------------------------------------------ */
/* 1. Write bullet points from rough notes                             */
/* ------------------------------------------------------------------ */

export interface BulletSuggestion {
  bullets: string[];
}

export type BulletEntry =
  | { kind: 'experience'; entry: Experience }
  | { kind: 'project'; entry: Project };

function entryHeading(target: BulletEntry): string {
  if (target.kind === 'project') return `Project: ${target.entry.name || 'Untitled project'}`;
  const e = target.entry;
  const dates = formatRange(e.start, e.end, e.current);
  return `Position: ${[e.title || 'Untitled role', e.company].filter(Boolean).join(' at ')}${dates ? ` (${dates})` : ''}`;
}

export function bulletQuestionsPrompt(target: BulletEntry, notes: string, job?: string): string {
  return [
    `Someone is writing resume bullet points for this ${target.kind === 'project' ? 'project' : 'job'}. Ask them 3 to 5 follow-up questions that would let you turn their notes into strong, specific bullet points.`,
    '',
    entryHeading(target),
    'Their notes:',
    notesBlock(
      notes,
      target.kind === 'project'
        ? '(No notes yet. Ask what they built, their part in it, and what it achieved.)'
        : '(No notes yet. Ask about their main responsibilities and biggest achievements in this role.)',
    ),
    jobBlock(job),
    job?.trim() ? 'Prefer questions that bring out experience relevant to the target job.' : '',
    'Guidelines:',
    QUESTION_STYLE,
    '',
    'JSON shape: {"questions": [{"question": "...", "hint": "e.g. ..."}]}',
  ].filter((l) => l !== '').join('\n');
}

export async function askBulletQuestions(cfg: AiConfig, target: BulletEntry, notes: string, job: string | undefined, opts: TaskOptions = {}): Promise<AiQuestion[]> {
  const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: bulletQuestionsPrompt(target, notes, job), json: true, maxTokens: 2048, ...opts });
  return parseQuestions(text);
}

function bulletGuidelines(target: BulletEntry): string[] {
  const tense = target.kind === 'experience' && target.entry.current ? 'present-tense' : 'past-tense';
  return [
    '- Write one bullet per distinct achievement or responsibility in the notes and answers: usually 2 to 6, fewer when there is little information. Never pad with generic bullets.',
    '- Merge each answer into the bullet it belongs to.',
    `- Start each bullet with a strong ${tense} action verb. Put the result or impact first where one is given.`,
    '- Keep each bullet under 200 characters.',
    '- Use the tools and results the person gave. Where a result has no number, add an estimated one in double quotes, as described below.',
    RULES,
  ];
}

export function writeBulletsPrompt(target: BulletEntry, notes: string, qa: QuestionAnswer[], job?: string): string {
  return [
    `Write resume bullet points for this ${target.kind === 'project' ? 'project' : 'job'} from the person's notes${qa.some((x) => x.answer.trim()) ? ' and answers' : ''}.`,
    '',
    entryHeading(target),
    'Their notes (rough, one idea per line):',
    notesBlock(notes, '(none)'),
    answeredBlock(qa),
    jobBlock(job),
    'Guidelines:',
    ...bulletGuidelines(target),
    '',
    'JSON shape: {"bullets": ["..."]}',
  ].filter((l) => l !== '').join('\n');
}

export async function writeBullets(
  cfg: AiConfig,
  target: BulletEntry,
  notes: string,
  qa: QuestionAnswer[],
  job: string | undefined,
  opts: TaskOptions = {},
): Promise<BulletSuggestion> {
  if (!notes.trim() && !qa.some((x) => x.answer.trim())) {
    throw new AiError('Type a few notes or answer at least one question first.', 'config');
  }
  const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: writeBulletsPrompt(target, notes, qa, job), json: true, maxTokens: 4096, ...opts });
  const data = parseJsonObject(text);
  const bullets = cleanList(data.bullets);
  if (!bullets.length) throw new AiError(FORMAT_ERROR, 'format');
  return { bullets };
}

export function bulletsFollowUpPrompt(target: BulletEntry, notes: string, qa: QuestionAnswer[], job?: string): string {
  return [
    `Someone is writing resume bullet points for this ${target.kind === 'project' ? 'project' : 'job'} and has answered your questions. Like a good editor, ask more if anything is still unclear; otherwise write the bullet points.`,
    '',
    entryHeading(target),
    'Their notes (rough, one idea per line):',
    notesBlock(notes, '(none)'),
    conversationBlock(qa),
    jobBlock(job),
    'Decide first:',
    FOLLOW_UP_RULES,
    '',
    'If you ask, guidelines for the questions:',
    QUESTION_STYLE,
    '',
    'If you write, guidelines for the bullet points:',
    ...bulletGuidelines(target),
    '',
    'JSON shape when you ask: {"questions": [{"question": "...", "hint": "e.g. ..."}]}',
    'JSON shape when you write: {"bullets": ["..."]}',
  ].filter((l) => l !== '').join('\n');
}

/**
 * After a round of answers: more questions if something is still unclear,
 * otherwise the bullet points. With `final`, it always writes.
 */
export async function continueBullets(
  cfg: AiConfig,
  target: BulletEntry,
  notes: string,
  qa: QuestionAnswer[],
  job: string | undefined,
  opts: TaskOptions & { final?: boolean } = {},
): Promise<NextStep<BulletSuggestion>> {
  const { final, ...rest } = opts;
  if (!notes.trim() && !qa.some((x) => x.answer.trim())) {
    throw new AiError('Answer at least one question, so there’s something to write about.', 'config');
  }
  if (!final) {
    const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: bulletsFollowUpPrompt(target, notes, qa, job), json: true, maxTokens: 4096, ...rest });
    const data = parseJsonObject(text);
    const bullets = cleanList(data.bullets);
    if (bullets.length) return { kind: 'write', result: { bullets } };
    const questions = freshQuestions(data, qa);
    if (questions.length) return { kind: 'ask', questions };
  }
  return { kind: 'write', result: await writeBullets(cfg, target, notes, qa, job, rest) };
}

/* ------------------------------------------------------------------ */
/* 2. Write or improve the summary                                     */
/* ------------------------------------------------------------------ */

/** Whole years from the first job's start to the latest end (or today), or 0 when unknown. */
export function yearsOfExperience(r: Resume, today = new Date()): number {
  const now = today.getFullYear() * 12 + today.getMonth();
  const jobs = r.experience.filter((e) => e.start);
  if (!jobs.length) return 0;
  const first = Math.min(...jobs.map((e) => dateValue(e.start)));
  const last = Math.max(...jobs.map((e) => (e.current || !e.end ? now : dateValue(e.end))));
  return Math.max(0, Math.floor((Math.min(last, now) - first) / 12));
}

/**
 * Ready-made opening lines for the summary, built from the resume without AI:
 * "Senior Product Manager with 9 years of experience", the headline, and so on.
 * The person picks one or writes their own.
 */
export function summaryIntros(r: Resume, today = new Date()): string[] {
  const latest = [...r.experience]
    .filter((e) => e.title.trim())
    .sort((a, b) => Number(b.current) - Number(a.current) || dateValue(b.start) - dateValue(a.start))[0];
  const title = latest?.title.trim() ?? '';
  const years = yearsOfExperience(r, today);
  const out: string[] = [];
  if (title && years >= 1) out.push(`${title} with ${years} ${years === 1 ? 'year' : 'years'} of experience`);
  else if (title) out.push(title);
  if (r.contact.headline.trim()) out.push(r.contact.headline.trim());
  if (title) {
    // Word stems, so "Product Management" counts as part of "Senior Product Manager".
    const stems = (s: string) => s.toLowerCase().split(/[^\p{L}\p{N}+#]+/u).filter(Boolean).map((w) => w.slice(0, 5));
    const inTitle = new Set(stems(title));
    const skills = r.skills
      .flatMap((g) => g.items)
      .map((x) => x.trim())
      .filter((x) => x && !stems(x).every((w) => inTitle.has(w)))
      .slice(0, 2);
    if (skills.length === 2) out.push(`${title} skilled in ${skills[0]} and ${skills[1]}`);
  } else {
    const school = r.education.find((e) => e.field.trim() || e.degree.trim());
    if (school) out.push(`${school.field.trim() || school.degree.trim()} graduate`);
  }
  const seen = new Set<string>();
  return out.filter((x) => {
    const k = x.toLowerCase();
    return seen.has(k) ? false : (seen.add(k), true);
  });
}

export function summaryPrompt(r: Resume, job?: string, intro = ''): string {
  const has = !!r.summary.trim();
  return [
    // The current summary is already in the resume context as "Current summary", so it is sent only once.
    has ? 'Improve the current professional summary of this resume.' : 'Write a professional summary for this resume.',
    "Think of it as the person's pitch to the hiring manager, boiled down to a few sentences: it is the first thing a recruiter reads, and in about 20 seconds it should make them want to interview this person.",
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    intro.trim() ? `How the person wants to be introduced: "${intro.trim()}". Open the summary with this, worded naturally.` : '',
    jobBlock(job),
    'Guidelines:',
    '- 2 to 4 sentences, 40 to 80 words. No "I", "me" or "my": write in the usual resume style.',
    `- First sentence: who they are, their years of experience and their specialty${intro.trim() ? ', following how they want to be introduced' : ''}. State years of experience only if the person said so or the dates clearly support the number.`,
    "- Then the proof: their strongest skills and the one or two most impressive achievements in the resume, with the resume's own numbers.",
    job?.trim()
      ? '- End with the value they bring to this employer and role, using the job posting\'s keywords only where the resume supports them.'
      : '- End with the value they bring to the kind of role the experience points to: what an employer gains by hiring them.',
    '- Every sentence must earn its place. Avoid clichés such as "results-driven", "go-getter", "hard-working", "passionate" or "team player".',
    RULES,
    '',
    'JSON shape: {"summary": "..."}',
  ].filter((l) => l !== '').join('\n');
}

export async function writeSummary(
  cfg: AiConfig,
  r: Resume,
  job: string | undefined,
  opts: TaskOptions = {},
  intro = '',
): Promise<string> {
  const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: summaryPrompt(r, job, intro), json: true, maxTokens: 2048, ...opts });
  const summary = cleanText(parseJsonObject(text).summary);
  if (!summary) throw new AiError(FORMAT_ERROR, 'format');
  return summary;
}

/* ------------------------------------------------------------------ */
/* 3. Tailor to a job posting                                          */
/* ------------------------------------------------------------------ */

export interface TailorResult {
  matchedKeywords: string[];
  missingKeywords: { keyword: string; advice: string }[];
  skillsToAdd: string[];
  summary: string;
  tips: string[];
}

export function tailorPrompt(r: Resume, job: string): string {
  const skills = r.skills.flatMap((g) => g.items).filter(Boolean);
  return [
    'Compare this resume with the job posting and help the person tailor the resume to it.',
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    '',
    'Job posting:',
    '"""',
    job.trim().slice(0, MAX_JOB_CHARS),
    '"""',
    '',
    'Return:',
    '- matchedKeywords: up to 15 important skills, tools or qualifications from the posting that the resume already shows.',
    '- missingKeywords: up to 10 important ones from the posting that the resume does not show. For each, one short sentence of advice on where it could go IF it is true for the person (e.g. "Add to Skills if you have used it", or which job\'s bullets could mention it).',
    `- skillsToAdd: skills from the posting that the resume clearly shows evidence of (in bullets, projects or education) but that are missing from its Skills list${skills.length ? ` (current Skills list: ${skills.join(', ')})` : ''}. Only include skills with clear evidence.`,
    '- summary: a tailored professional summary of 40 to 70 words, built from the resume.',
    '- tips: up to 4 short, specific suggestions for tailoring the resume (for example which bullet to move up or reword).',
    '',
    'Use keywords exactly as the posting writes them, so they match what an ATS searches for.',
    RULES,
    '',
    'JSON shape: {"matchedKeywords": ["..."], "missingKeywords": [{"keyword": "...", "advice": "..."}], "skillsToAdd": ["..."], "summary": "...", "tips": ["..."]}',
  ].join('\n');
}

export async function tailorToJob(cfg: AiConfig, r: Resume, job: string, opts: TaskOptions = {}): Promise<TailorResult> {
  if (job.trim().length < 80) throw new AiError('Paste the full job posting first (at least a few sentences).', 'config');
  const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: tailorPrompt(r, job), json: true, maxTokens: 4096, ...opts });
  const d = parseJsonObject(text);
  const have = new Set(r.skills.flatMap((g) => g.items).map((s) => s.trim().toLowerCase()));
  const missing = arr(d.missingKeywords)
    .map((m) => ({ keyword: cleanText(m.keyword), advice: cleanText(m.advice) }))
    .filter((m) => m.keyword);
  // Some models return missing keywords as plain strings.
  for (const s of cleanList(Array.isArray(d.missingKeywords) ? d.missingKeywords.filter((x) => typeof x === 'string') : [])) {
    missing.push({ keyword: s, advice: '' });
  }
  const result: TailorResult = {
    matchedKeywords: cleanList(d.matchedKeywords).slice(0, 20),
    missingKeywords: missing.slice(0, 12),
    skillsToAdd: [...new Set(cleanList(d.skillsToAdd))].filter((s) => !have.has(s.toLowerCase())).slice(0, 15),
    summary: cleanText(d.summary),
    tips: cleanList(d.tips).slice(0, 5),
  };
  if (!result.matchedKeywords.length && !result.missingKeywords.length && !result.summary) throw new AiError(FORMAT_ERROR, 'format');
  return result;
}

/* ------------------------------------------------------------------ */
/* 4. Read an imported file                                            */
/* ------------------------------------------------------------------ */

const READER_SYSTEM =
  'You extract resume data into JSON. Copy the text exactly as written: do not rewrite, shorten, translate, correct or invent anything. Respond with only a JSON object, with no text before or after it.';

export function readPrompt(text: string, linkedin: boolean): string {
  return [
    `Extract this ${linkedin ? 'LinkedIn profile (saved as PDF)' : 'resume'} into JSON with exactly this shape:`,
    '{',
    '  "contact": {"fullName": "", "headline": "", "email": "", "phone": "", "location": "", "linkedin": "", "website": ""},',
    '  "summary": "",',
    '  "experience": [{"title": "", "company": "", "location": "", "start": "", "end": "", "current": false, "bullets": [""]}],',
    '  "education": [{"school": "", "degree": "", "field": "", "location": "", "start": "", "end": "", "gpa": "", "details": [""]}],',
    '  "skills": [{"category": "", "items": [""]}],',
    '  "certifications": [{"name": "", "issuer": "", "date": ""}],',
    '  "projects": [{"name": "", "link": "", "start": "", "end": "", "bullets": [""]}],',
    '  "languages": [{"name": "", "proficiency": ""}],',
    '  "otherSections": [{"title": "", "entries": [{"heading": "", "subheading": "", "dates": "", "bullets": [""]}]}],',
    '  "unplaced": [""]',
    '}',
    '',
    'Rules:',
    '- Dates: "YYYY-MM" when the month is known, "YYYY" when only the year is known, "" when there is none. For a current job or study, set "current": true (experience only) and "end": "".',
    '- One string per bullet point, without the bullet symbol. Join lines that were wrapped in the middle of a sentence. A plain paragraph describing a job becomes its bullets, one per sentence.',
    '- headline: the professional title or tagline shown near the name, if any.',
    '- skills: keep the person\'s own groups (e.g. "Languages: …" becomes category "Languages"). Use "" as the category when skills are not grouped.',
    '- degree is the qualification (e.g. "Bachelor of Science"); field is the subject (e.g. "Computer Science").',
    '- Put awards, volunteering, publications, interests and any other section in otherSections, with its original heading as the title.',
    linkedin
      ? '- This is LinkedIn\'s PDF: the left column holds Contact, Top Skills, Languages, Certifications and Honors-Awards. When one company lists several roles, make one experience entry per role with the same company. Ignore "Page 1 of 3" footers and durations such as "2 years 3 months".'
      : '- Ignore page numbers and repeated page headers or footers.',
    '- Put text you cannot place anywhere in "unplaced". Leave a field as "" rather than guessing.',
    '',
    'Text of the file:',
    '"""',
    text.slice(0, MAX_IMPORT_CHARS),
    '"""',
  ].join('\n');
}

export interface ReadResult {
  resume: Resume;
  unplaced: string[];
  truncated: boolean;
}

export async function readResume(cfg: AiConfig, text: string, linkedin: boolean, opts: TaskOptions = {}): Promise<ReadResult> {
  if (!text.trim()) throw new AiError('This file has no text to read.', 'config');
  const answer = await complete(cfg, { system: READER_SYSTEM, prompt: readPrompt(text, linkedin), json: true, maxTokens: 16_000, ...opts });
  const data = parseJsonObject(answer);
  const resume = resumeFromAi(data);
  return { resume, unplaced: cleanList(data.unplaced), truncated: text.length > MAX_IMPORT_CHARS };
}

/** Turn the AI's JSON into a valid Resume, dropping anything malformed. */
export function resumeFromAi(data: Record<string, unknown>): Resume {
  const r = emptyResume();
  const c = obj(data.contact);
  r.contact = {
    fullName: cleanText(c.fullName),
    headline: cleanText(c.headline),
    email: cleanText(c.email),
    phone: cleanText(c.phone),
    location: cleanText(c.location),
    linkedin: cleanText(c.linkedin),
    website: cleanText(c.website),
  };
  r.summary = typeof data.summary === 'string' ? data.summary.replace(/[ \t]+/g, ' ').trim() : '';

  r.experience = arr(data.experience)
    .map((e) => {
      const current = e.current === true || /present|current/i.test(cleanText(e.end));
      return newExperience({
        title: cleanText(e.title),
        company: cleanText(e.company),
        location: cleanText(e.location),
        start: cleanDate(e.start),
        end: current ? '' : cleanDate(e.end),
        current,
        bullets: cleanList(e.bullets),
      });
    })
    .filter((e) => e.title || e.company || e.bullets.length);

  r.education = arr(data.education)
    .map((e) =>
      newEducation({
        school: cleanText(e.school),
        degree: cleanText(e.degree),
        field: cleanText(e.field),
        location: cleanText(e.location),
        start: cleanDate(e.start),
        end: cleanDate(e.end),
        gpa: cleanText(e.gpa),
        details: cleanList(e.details),
      }),
    )
    .filter((e) => e.school || e.degree);

  r.skills = arr(data.skills)
    .map((g) => newSkillGroup({ category: cleanText(g.category), items: cleanList(g.items) }))
    .filter((g) => g.items.length);
  // Accept a flat list of skills too.
  if (!r.skills.length && Array.isArray(data.skills)) {
    const flat = cleanList(data.skills);
    if (flat.length) r.skills = [newSkillGroup({ items: flat })];
  }

  r.certifications = arr(data.certifications)
    .map((x) => newCertification({ name: cleanText(x.name), issuer: cleanText(x.issuer), date: cleanDate(x.date) }))
    .filter((x) => x.name);
  r.projects = arr(data.projects)
    .map((x) => newProject({ name: cleanText(x.name), link: cleanText(x.link), start: cleanDate(x.start), end: cleanDate(x.end), bullets: cleanList(x.bullets) }))
    .filter((x) => x.name || x.bullets.length);
  r.languages = arr(data.languages)
    .map((x) => newLanguage({ name: cleanText(x.name), proficiency: cleanText(x.proficiency) }))
    .filter((x) => x.name);

  for (const s of arr(data.otherSections)) {
    const entries = arr(s.entries)
      .map((e) => newCustomEntry({ heading: cleanText(e.heading), subheading: cleanText(e.subheading), dates: cleanText(e.dates), bullets: cleanList(e.bullets) }))
      .filter((e) => e.heading || e.subheading || e.bullets.length);
    if (!entries.length) continue;
    const section = newCustomSection({ title: cleanText(s.title) || 'Other', entries });
    r.custom.push(section);
    r.settings.sectionOrder.push(`custom:${section.id}`);
  }
  return r;
}

/* ------------------------------------------------------------------ */
/* 5. Review the whole resume                                          */
/* ------------------------------------------------------------------ */

export type ReviewAreaId = 'impact' | 'clarity' | 'relevance' | 'presentation';

export const REVIEW_AREAS: { id: ReviewAreaId; label: string; about: string }[] = [
  { id: 'impact', label: 'Impact', about: 'results and numbers, not just duties' },
  { id: 'clarity', label: 'Clarity', about: 'strong action verbs and short bullets that are easy to skim in a few seconds' },
  { id: 'relevance', label: 'Relevance', about: 'focus on the target role, with the skills and keywords recruiters search for' },
  { id: 'presentation', label: 'Presentation', about: 'structure, length, consistency and complete details' },
];

/** Where a review point applies, so the app can jump there. */
export type ReviewWhere =
  | { section: 'experience' | 'projects' | 'education'; id?: string }
  | { section: 'contact' | 'summary' | 'skills' | 'certifications' | 'languages' };

export interface ReviewImprovement {
  priority: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  /** An example rewrite; guessed numbers are in double quotes. */
  example: string;
  where: ReviewWhere | null;
}

export interface ResumeReview {
  /** 0 to 100. */
  score: number;
  verdict: string;
  /** How it compares with strong resumes of people hired at top companies. */
  benchmark: string;
  areas: { id: ReviewAreaId; label: string; score: number; note: string }[];
  strengths: string[];
  improvements: ReviewImprovement[];
}

const REVIEWER_SYSTEM =
  'You are a senior recruiter and resume coach. You have hired for top companies such as Google, Amazon, Microsoft, Apple, Meta, McKinsey and Goldman Sachs, and you know what the resumes of people who were hired there look like. Your feedback is honest, specific and encouraging. Respond with only a JSON object, with no text before or after it.';

/** The resume as the reviewer sees it: no contact details, only whether each one is there. */
export function reviewInput(r: Resume, pageCount: number): { text: string; refs: Map<string, EntryRef> } {
  const refs = new Map<string, EntryRef>();
  const c = r.contact;
  const contact: [string, string][] = [['name', c.fullName], ['email', c.email], ['phone', c.phone], ['location', c.location], ['LinkedIn', c.linkedin], ['website', c.website]];
  const has = contact.filter(([, v]) => v.trim()).map(([k]) => k);
  const missing = contact.filter(([, v]) => !v.trim()).map(([k]) => k);
  const lines = [
    `Contact details on the resume: ${has.join(', ') || 'none'}${missing.length ? `. Missing: ${missing.join(', ')}` : ''}.`,
    resumeContext(r, refs) || '(The resume is almost empty.)',
  ];
  if (pageCount > 0) lines.push(`Length: ${pageCount} page${pageCount === 1 ? '' : 's'}.`);
  return { text: lines.join('\n'), refs };
}

export function reviewPrompt(input: string, job?: string): string {
  const j = job?.trim();
  return [
    'Review this resume. Compare it with strong, real resumes of people who were hired at top companies (for example Google, Amazon, Microsoft or McKinsey) for similar roles. Say how close it is to that standard and what would close the gap.',
    '',
    'Resume (contact details are left out for privacy; jobs, schools and projects are labeled [E1], [S1], [P1] so you can point to them):',
    '"""',
    input,
    '"""',
    j ? `\nThe person is applying for this job, so judge relevance against it:\n"""\n${j.slice(0, MAX_JOB_CHARS)}\n"""\n` : '',
    'Scoring:',
    '- score: 0 to 100 for the whole resume. 90 or more: it would stand out at a top company. 75 to 89: strong, with a few things to sharpen. 60 to 74: solid, but clearly behind the best resumes. Below 60: needs significant work. Be honest: most first drafts score between 50 and 75.',
    `- areas: score each from 0 to 10, with one short sentence on why. ${REVIEW_AREAS.map((a) => `${a.id}: ${a.about}`).join('; ')}.`,
    '',
    'Also return:',
    '- verdict: one sentence on whether it is ready to send to a top company.',
    '- benchmark: 2 or 3 sentences comparing it with those strong resumes: what they do that this one does not yet do, and where this one already matches them.',
    '- strengths: up to 4 specific things that already work well.',
    '- improvements: up to 6, most important first. Each has a priority (high, medium or low), a short title, a detail of one or two sentences saying exactly what to change, the section it is about (contact, summary, experience, education, skills, projects, certifications or languages), the entry label when it is about one entry (e.g. "E1"), and an optional example rewrite. ' +
      'In examples, put any number the person has not given in double quotes, for example Cut onboarding time by "30%", so they know to replace it with the real figure.',
    '',
    'Rules:',
    '- Judge only what the resume says. Do not assume facts about the person or comment on personal traits such as age or gender.',
    '- Contact details are left out on purpose: only judge whether each one is present.',
    '- Write in the same language as the resume. Plain text only: no markdown or emoji.',
    '',
    'JSON shape: {"score": 0, "verdict": "...", "benchmark": "...", "areas": {"impact": {"score": 0, "note": "..."}, "clarity": {"score": 0, "note": "..."}, "relevance": {"score": 0, "note": "..."}, "presentation": {"score": 0, "note": "..."}}, "strengths": ["..."], "improvements": [{"priority": "high", "title": "...", "detail": "...", "section": "experience", "entry": "E1", "example": "..."}]}',
  ].filter((l) => l !== '').join('\n');
}

const num = (v: unknown): number => (typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v) : NaN);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(n)));

const REVIEW_SECTIONS = ['contact', 'summary', 'experience', 'education', 'skills', 'projects', 'certifications', 'languages'] as const;

function reviewWhere(section: unknown, entry: unknown, refs: Map<string, EntryRef>): ReviewWhere | null {
  const ref = refs.get(cleanText(entry).replace(/[[\]\s]/g, '').toUpperCase());
  if (ref) return { section: ref.section, id: ref.id };
  let s = cleanText(section).toLowerCase();
  if (/experience|work|job/.test(s)) s = 'experience';
  if (/project/.test(s)) s = 'projects';
  if (/skill/.test(s)) s = 'skills';
  if (/certif/.test(s)) s = 'certifications';
  if (/language/.test(s)) s = 'languages';
  if (/contact|header/.test(s)) s = 'contact';
  if (/summary|profile/.test(s)) s = 'summary';
  return (REVIEW_SECTIONS as readonly string[]).includes(s) ? ({ section: s } as ReviewWhere) : null;
}

export function parseReview(text: string, refs: Map<string, EntryRef>): ResumeReview {
  const d = parseJsonObject(text);
  // Areas may come as an object keyed by id or as a list.
  const rawAreas = obj(d.areas);
  const list = arr(d.areas);
  const areas = REVIEW_AREAS.map((a) => {
    const x = Object.keys(rawAreas).length ? obj(rawAreas[a.id]) : list.find((y) => cleanText(y.id ?? y.area ?? y.name).toLowerCase() === a.id) ?? {};
    const score = num(x.score);
    return { id: a.id, label: a.label, score: Number.isFinite(score) ? clamp(score, 0, 10) : NaN, note: cleanText(x.note) };
  }).filter((a) => Number.isFinite(a.score));

  let score = num(d.score);
  if (!Number.isFinite(score) && areas.length) score = (areas.reduce((n, a) => n + a.score, 0) / areas.length) * 10;
  const improvements = arr(d.improvements)
    .map((m): ReviewImprovement => {
      const p = cleanText(m.priority).toLowerCase();
      return {
        priority: p === 'high' || p === 'low' ? p : 'medium',
        title: cleanText(m.title),
        detail: cleanText(m.detail),
        example: cleanText(m.example),
        where: reviewWhere(m.section, m.entry, refs),
      };
    })
    .filter((m) => m.title || m.detail)
    .slice(0, 6);
  const verdict = cleanText(d.verdict);
  if (!Number.isFinite(score) || (!verdict && !improvements.length)) throw new AiError(FORMAT_ERROR, 'format');
  return {
    score: clamp(score, 0, 100),
    verdict,
    benchmark: cleanText(d.benchmark),
    areas,
    strengths: cleanList(d.strengths).slice(0, 4),
    improvements,
  };
}

export async function reviewResume(cfg: AiConfig, r: Resume, pageCount: number, job: string | undefined, opts: TaskOptions = {}): Promise<ResumeReview> {
  const { text, refs } = reviewInput(r, pageCount);
  const answer = await complete(cfg, { system: REVIEWER_SYSTEM, prompt: reviewPrompt(text, job), json: true, maxTokens: 4096, ...opts });
  return parseReview(answer, refs);
}

/* ------------------------------------------------------------------ */
/* 6. Write the Skills section                                         */
/* ------------------------------------------------------------------ */

export interface SkillsSuggestion {
  groups: { category: string; items: string[] }[];
  /** Skills the job posting asks for that the resume doesn't show; never added for the person. */
  notInResume: string[];
}

export function skillsPrompt(r: Resume, job?: string): string {
  const j = job?.trim();
  return [
    j ? 'Write the Skills section of this resume for the job posting below.' : 'Write the Skills section of this resume.',
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    j ? `\nJob posting:\n"""\n${j.slice(0, MAX_JOB_CHARS)}\n"""\n` : '',
    'Guidelines:',
    '- Keep the skills the resume already lists under "Skills": the person chose them. Drop one only if it is clearly unrelated to the target role.',
    '- Add the tools, technologies, methods and abilities that the experience, projects, education and certifications show or clearly imply.',
    j
      ? '- Put the skills the job posting asks for first, written exactly as the posting writes them, so an ATS can match them. Include a skill from the posting only when the resume shows evidence of it.'
      : '- Put the skills most relevant to the role the experience points to first.',
    j ? '- notInResume: up to 10 skills the posting asks for that the resume does not show. Do not put these in the groups.' : '',
    '- Use 2 to 4 groups with short names (for example "Technical", "Tools" or "Methods"), 3 to 10 skills each, 8 to 25 in total. With fewer than 8 skills, use one group whose name is "".',
    '- Each skill is a short name of 1 to 4 words: no sentences, levels or years. Leave out spoken languages when the resume has a Languages section. Include soft skills only when the experience clearly shows them.',
    '- Write in the same language as the resume. Plain text only.',
    '',
    `JSON shape: {"groups": [{"category": "...", "items": ["..."]}]${j ? ', "notInResume": ["..."]' : ''}}`,
  ].filter((l) => l !== '').join('\n');
}

export function parseSkills(text: string): SkillsSuggestion {
  const d = parseJsonObject(text);
  const seen = new Set<string>();
  const keep = (s: string) => {
    const k = s.toLowerCase();
    if (s.length > 60 || seen.has(k)) return false;
    seen.add(k);
    return true;
  };
  let groups = arr(d.groups)
    .map((g) => ({ category: cleanText(g.category), items: cleanList(g.items).filter(keep) }))
    .filter((g) => g.items.length);
  // Some models send a flat list instead of groups.
  if (!groups.length) {
    const flat = cleanList(Array.isArray(d.groups) ? d.groups : d.skills).filter(keep);
    if (flat.length) groups = [{ category: '', items: flat }];
  }
  if (!groups.length) throw new AiError(FORMAT_ERROR, 'format');
  return {
    groups: groups.slice(0, 6),
    notInResume: cleanList(d.notInResume).filter((s) => !seen.has(s.toLowerCase())).slice(0, 10),
  };
}

export async function suggestSkills(cfg: AiConfig, r: Resume, job: string | undefined, opts: TaskOptions = {}): Promise<SkillsSuggestion> {
  const text = await complete(cfg, { system: EDITOR_SYSTEM, prompt: skillsPrompt(r, job), json: true, maxTokens: 2048, ...opts });
  return parseSkills(text);
}

/* ------------------------------------------------------------------ */
/* Cover letter                                                        */
/* ------------------------------------------------------------------ */

export interface CoverLetterDraft {
  /** The employer's name, when the posting gives it. */
  company: string;
  /** The hiring manager's name, when the posting gives it. */
  recipient: string;
  paragraphs: string[];
}

const LETTER_SYSTEM =
  'You are a careful career writer. You write cover letters that are specific, honest and easy to read, without adding anything that is not true. Respond with only a JSON object, with no text before or after it.';

export function coverLetterPrompt(r: Resume, job: string, notes = '', current = ''): string {
  return [
    current.trim() ? 'Improve this cover letter for the job posting below.' : 'Write a cover letter for this person, for the job posting below.',
    'Think of it as a short, confident pitch from one professional to another: the hiring manager should finish it wanting to read the resume and call this person.',
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    '',
    'Job posting:',
    '"""',
    job.trim().slice(0, MAX_JOB_CHARS),
    '"""',
    notes.trim() ? `\nWhat the person wants to mention: "${notes.trim()}". Work this in naturally.` : '',
    current.trim() ? `\nTheir current draft. Keep what works, and make it stronger:\n"""\n${current.trim()}\n"""` : '',
    '',
    'Guidelines:',
    '- 250 to 350 words, in 3 or 4 short paragraphs. First person (I, my), warm and professional.',
    '- Opening: the role, named as the posting names it, and in one sentence why this person is a strong fit. Do not open with "I am writing to apply" or "I am excited to apply".',
    "- Middle: two or three achievements from the resume that match the posting's main requirements. Tie each one to what the employer needs, using the resume's own numbers.",
    '- Show why this company, using only what the posting says about the company, its product or its mission. Never invent facts about the company.',
    '- Close briefly and confidently, inviting a conversation.',
    "- Use the posting's keywords where the resume supports them.",
    '- Never invent employers, job titles, dates, skills, numbers or achievements. Copy numbers exactly as the resume writes them, including any double quotes around them (they mark estimates the person will replace), and add no other numbers.',
    '- Leave out the greeting ("Dear ...") and the sign-off ("Sincerely" and the name): the app adds them.',
    '- No placeholders such as [Company Name]: if the posting does not name something, write around it.',
    '- Avoid clichés such as "results-driven", "passionate", "team player" or "hit the ground running".',
    '- Write in the same language as the job posting. Plain text only: no markdown or emoji.',
    '',
    'JSON shape: {"company": "the employer\'s name from the posting, or empty", "hiringManager": "the hiring manager\'s name if the posting gives one, or empty", "paragraphs": ["...", "..."]}',
  ].filter((l, i, all) => l !== '' || (all[i - 1] ?? '') !== '').join('\n');
}

/** The paragraphs of an AI letter, without a greeting or sign-off it may have added anyway. */
export function parseCoverLetter(text: string): CoverLetterDraft {
  const d = parseJsonObject(text);
  let paragraphs = (Array.isArray(d.paragraphs) ? d.paragraphs : typeof d.letter === 'string' ? d.letter.split(/\n\s*\n/) : [])
    .map(cleanText)
    .filter(Boolean);
  if (paragraphs.length && /^(dear|hello|hi|to whom)\b/i.test(paragraphs[0]) && paragraphs[0].length < 80) paragraphs = paragraphs.slice(1);
  while (paragraphs.length > 1 && /^(sincerely|best|kind regards|warm regards|regards|yours|respectfully)\b[^.!?]{0,60}$/i.test(paragraphs[paragraphs.length - 1])) {
    paragraphs = paragraphs.slice(0, -1);
  }
  const words = paragraphs.join(' ').split(/\s+/).filter(Boolean).length;
  if (words < 60) throw new AiError(FORMAT_ERROR, 'format');
  return { company: cleanText(d.company), recipient: cleanText(d.hiringManager ?? d.recipient), paragraphs };
}

export async function writeCoverLetter(
  cfg: AiConfig,
  r: Resume,
  job: string,
  opts: TaskOptions = {},
  extra: { notes?: string; current?: string } = {},
): Promise<CoverLetterDraft> {
  if (job.trim().length < 80) throw new AiError('Paste the full job posting first (at least a few sentences).', 'config');
  const prompt = coverLetterPrompt(r, job, extra.notes, extra.current);
  const text = await complete(cfg, { system: LETTER_SYSTEM, prompt, json: true, maxTokens: 4096, ...opts });
  return parseCoverLetter(text);
}

/* ------------------------------------------------------------------ */
/* Interview prep                                                      */
/* ------------------------------------------------------------------ */

const INTERVIEW_SYSTEM =
  'You are an experienced interview coach. You help people prepare honest, specific answers from their real experience. Respond with only a JSON object, with no text before or after it.';

const QUESTION_GROUPS: QuestionGroup[] = ['about', 'experience', 'role', 'ask'];

export type QuestionDraft = Pick<InterviewQuestion, 'group' | 'question' | 'why'>;

function postingBlock(job: string): string[] {
  const j = job.trim();
  return j ? ['', 'Job posting:', '"""', j.slice(0, MAX_JOB_CHARS), '"""'] : [];
}

const joinPrompt = (lines: string[]) => lines.filter((l, i, all) => l !== '' || (all[i - 1] ?? '') !== '').join('\n');

/** With `existing`, asks for more questions that don't repeat them. */
export function interviewQuestionsPrompt(r: Resume, job: string, existing: string[] = []): string {
  const hasJob = job.trim().length > 0;
  const more = existing.length > 0;
  const target = hasJob ? 'for the job posting below' : 'for the kind of role their resume points to';
  return joinPrompt([
    more ? `Suggest more interview questions for this person, ${target}.` : `Prepare likely interview questions for this person, ${target}.`,
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    ...postingBlock(job),
    more ? `\nThey already have these questions. Do not repeat or rephrase them:\n${existing.map((q) => `- ${q}`).join('\n')}` : '',
    '',
    'Guidelines:',
    more
      ? '- 6 new questions, mostly in the "experience" and "role" groups.'
      : '- 12 questions: 3 "about", 4 "experience", 3 "role" and 2 or 3 "ask".',
    '- "about": the openers, such as tell me about yourself, why this role, and what they are looking for next.',
    '- "experience": behavioral questions about specific achievements on the resume. Name the achievement, for example "Tell me about launching instant payouts. What was your part in it?". Include one about a setback or disagreement.',
    hasJob
      ? "- \"role\": questions about the posting's main requirements, including at least one requirement the resume does not clearly show."
      : '- "role": questions about the skills this kind of role needs.',
    '- "ask": questions the person can ask the interviewer at the end, specific to this job and team. Nothing about pay, perks or time off.',
    '- why: one short sentence to the person ("They want to see ...") on what the interviewer wants to learn. For "ask", why it is a good question to ask.',
    '- Never invent facts about the company or the person.',
    `- Write in the same language as ${hasJob ? 'the job posting' : 'the resume'}. Plain text only.`,
    '',
    'JSON shape: {"questions": [{"group": "about | experience | role | ask", "question": "...", "why": "..."}]}',
  ]);
}

export function parseInterviewQuestions(text: string, existing: string[] = []): QuestionDraft[] {
  const d = parseJsonObject(text);
  const key = (q: string) => q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const seen = new Set(existing.map(key));
  const out: QuestionDraft[] = [];
  for (const q of arr(d.questions)) {
    const question = cleanText(q.question);
    const g = cleanText(q.group).toLowerCase() as QuestionGroup;
    if (!question || question.length > 300 || seen.has(key(question))) continue;
    seen.add(key(question));
    out.push({ group: QUESTION_GROUPS.includes(g) ? g : 'role', question, why: cleanText(q.why) });
  }
  if (out.length < (existing.length ? 1 : 3)) throw new AiError(FORMAT_ERROR, 'format');
  return out.slice(0, 16);
}

export async function suggestInterviewQuestions(
  cfg: AiConfig,
  r: Resume,
  job: string,
  opts: TaskOptions = {},
  existing: string[] = [],
): Promise<QuestionDraft[]> {
  const text = await complete(cfg, { system: INTERVIEW_SYSTEM, prompt: interviewQuestionsPrompt(r, job, existing), json: true, maxTokens: 3000, ...opts });
  return parseInterviewQuestions(text, existing);
}

export function talkingPointsPrompt(r: Resume, job: string, q: QuestionDraft, current = ''): string {
  const shape =
    q.group === 'experience'
      ? '- Follow the story: "Situation: ...", "What I did: ...", "Result: ..." and, if it helps, "Why it matters here: ..." linking it to this job.'
      : q.group === 'about'
        ? '- For an opener: where they are now, the experience that led here, and why this job is the next step.'
        : '- Point to evidence from the resume. If the resume does not show what is asked, say how to answer honestly: related experience, and how they would close the gap.';
  return joinPrompt([
    current.trim() ? 'Improve these talking points for an interview question.' : 'Write talking points for an interview question, from this person’s resume.',
    '',
    `Question: "${q.question}"`,
    q.why ? `What the interviewer wants to learn: ${q.why}` : '',
    '',
    'Resume:',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    ...postingBlock(job),
    current.trim() ? `\nTheir current notes. Keep what works:\n"""\n${current.trim()}\n"""` : '',
    '',
    'Guidelines:',
    '- 3 to 5 talking points, not a script: short phrases the person can glance at, each under 25 words.',
    shape,
    '- First person (I, my) is fine. Say what the person did themselves, not only the team.',
    '- Use only facts from the resume and their notes. Copy numbers exactly as written, including any double quotes around them. Where a number would make a point stronger and none is given, add a modest estimate in double quotes, like "20%", for the person to replace with the real figure.',
    '- Write in the same language as the question. Plain text only.',
    '',
    'JSON shape: {"points": ["...", "..."]}',
  ]);
}

export function parseTalkingPoints(text: string): string[] {
  const points = cleanList(parseJsonObject(text).points).slice(0, 8);
  if (!points.length) throw new AiError(FORMAT_ERROR, 'format');
  return points;
}

export async function draftTalkingPoints(
  cfg: AiConfig,
  r: Resume,
  job: string,
  q: QuestionDraft,
  opts: TaskOptions = {},
  current = '',
): Promise<string[]> {
  const text = await complete(cfg, { system: INTERVIEW_SYSTEM, prompt: talkingPointsPrompt(r, job, q, current), json: true, maxTokens: 1500, ...opts });
  return parseTalkingPoints(text);
}

export function answerFeedbackPrompt(r: Resume, job: string, q: QuestionDraft, answer: string): string {
  return joinPrompt([
    'Give feedback on this practice answer to an interview question.',
    '',
    `Question: "${q.question}"`,
    q.why ? `What the interviewer wants to learn: ${q.why}` : '',
    '',
    'Their answer, typed the way they would say it:',
    '"""',
    answer.trim().slice(0, 6000),
    '"""',
    '',
    'Their resume, for context (the answer may mention things the resume leaves out):',
    '"""',
    resumeContext(r) || '(The resume is almost empty.)',
    '"""',
    ...postingBlock(job),
    '',
    'Guidelines:',
    '- Be honest and encouraging, like a good coach. Write to the person ("you").',
    '- answered: "yes" if it answers the question directly, "partly" if it drifts or leaves part out, "no" if it misses it.',
    '- summary: one sentence on how the answer comes across.',
    '- strengths: 1 to 3 specific things that work.',
    '- improve: 1 to 3 specific fixes, most important first, such as a missing result or number, too much "we" and too little of what they did, a slow start, or no clear ending. Quote their words when you point at something.',
    '- Do not rewrite the whole answer.',
    '- Write in the same language as the answer. Plain text only.',
    '',
    'JSON shape: {"answered": "yes | partly | no", "summary": "...", "strengths": ["..."], "improve": ["..."]}',
  ]);
}

export function parseAnswerFeedback(text: string): AnswerFeedback {
  const d = parseJsonObject(text);
  const a = cleanText(d.answered).toLowerCase();
  const fb: AnswerFeedback = {
    answered: a === 'yes' || a === 'no' ? a : 'partly',
    summary: cleanText(d.summary),
    strengths: cleanList(d.strengths).slice(0, 4),
    improve: cleanList(d.improve).slice(0, 4),
  };
  if (!fb.summary && !fb.strengths.length && !fb.improve.length) throw new AiError(FORMAT_ERROR, 'format');
  return fb;
}

export async function reviewPracticeAnswer(
  cfg: AiConfig,
  r: Resume,
  job: string,
  q: QuestionDraft,
  answer: string,
  opts: TaskOptions = {},
): Promise<AnswerFeedback> {
  if (answer.trim().split(/\s+/).length < 15) throw new AiError('Write a little more first: a few sentences, the way you would say it.', 'config');
  const text = await complete(cfg, { system: INTERVIEW_SYSTEM, prompt: answerFeedbackPrompt(r, job, q, answer), json: true, maxTokens: 1500, ...opts });
  return parseAnswerFeedback(text);
}
