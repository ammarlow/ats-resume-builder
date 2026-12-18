import { hasNumber } from '../ats/bullets';
import { uid } from './factories';

/**
 * Interview prep for one resume and its job posting: likely questions, the
 * person's talking points, and their last practice answer. It needs AI, so the
 * tab only shows when AI is set up; the saved prep is kept either way.
 */

export type QuestionGroup = 'about' | 'experience' | 'role' | 'ask';

export const GROUPS: { id: QuestionGroup; title: string; sub: string }[] = [
  { id: 'about', title: 'About you', sub: 'The openers nearly every interview starts with.' },
  { id: 'experience', title: 'Your experience', sub: 'Stories from your resume. Say what you did and what came of it.' },
  { id: 'role', title: 'The job', sub: 'What this job asks for, including what your resume doesn’t show yet.' },
  { id: 'ask', title: 'Questions to ask them', sub: 'Have 2 or 3 ready for the end of the interview.' },
];

/** Feedback on one practice answer, from AI. */
export interface AnswerFeedback {
  /** Did the answer address the question? */
  answered: 'yes' | 'partly' | 'no';
  /** One sentence. */
  summary: string;
  strengths: string[];
  improve: string[];
}

export interface PracticeAttempt {
  answer: string;
  feedback: AnswerFeedback | null;
  /** The answer the feedback was for, so edited answers don't show stale feedback. */
  feedbackFor: string;
}

export interface InterviewQuestion {
  id: string;
  group: QuestionGroup;
  question: string;
  /** What the interviewer wants to learn (from AI; empty for the person's own questions). */
  why: string;
  /** The person's talking points. */
  notes: string;
  practice: PracticeAttempt | null;
}

export interface InterviewPrep {
  questions: InterviewQuestion[];
  /** The job posting the list was made for, to notice when it has changed. */
  job: string;
}

export const emptyInterview = (): InterviewPrep => ({ questions: [], job: '' });

export function newQuestion(p: Partial<InterviewQuestion> & Pick<InterviewQuestion, 'group' | 'question'>): InterviewQuestion {
  return { id: uid(), why: '', notes: '', practice: null, ...p };
}

const GROUP_IDS = new Set(GROUPS.map((g) => g.id));
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const strList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []);

function normalizeFeedback(v: unknown): AnswerFeedback | null {
  if (!v || typeof v !== 'object') return null;
  const f = v as Record<string, unknown>;
  const answered = f.answered === 'yes' || f.answered === 'partly' || f.answered === 'no' ? f.answered : 'partly';
  return { answered, summary: str(f.summary), strengths: strList(f.strengths), improve: strList(f.improve) };
}

function normalizePractice(v: unknown): PracticeAttempt | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Record<string, unknown>;
  if (!str(p.answer).trim()) return null;
  return { answer: str(p.answer), feedback: normalizeFeedback(p.feedback), feedbackFor: str(p.feedbackFor) };
}

/** Interview prep from storage or a backup, with anything missing filled in. */
export function normalizeInterview(input: unknown): InterviewPrep {
  if (!input || typeof input !== 'object') return emptyInterview();
  const d = input as Record<string, unknown>;
  const seen = new Set<string>();
  const questions = (Array.isArray(d.questions) ? d.questions : [])
    .filter((q): q is Record<string, unknown> => !!q && typeof q === 'object')
    .filter((q) => str(q.question).trim())
    .map((q) => {
      let id = str(q.id) || uid();
      if (seen.has(id)) id = uid();
      seen.add(id);
      return {
        id,
        group: GROUP_IDS.has(q.group as QuestionGroup) ? (q.group as QuestionGroup) : 'role',
        question: str(q.question).trim(),
        why: str(q.why),
        notes: str(q.notes),
        practice: normalizePractice(q.practice),
      };
    });
  return { questions, job: str(d.job) };
}

/** Questions you answer (all but the ones you ask them). */
export const canPractice = (q: InterviewQuestion) => q.group !== 'ask';

/* ------------------------------------------------------------------ */
/* Instant checks on a practice answer (no AI)                         */
/* ------------------------------------------------------------------ */

/** About 140 words a minute: a calm interview pace. */
export const WORDS_PER_MINUTE = 140;

export interface AnswerStats {
  words: number;
  /** How long it takes to say, in seconds. */
  seconds: number;
  hasNumber: boolean;
  /** "I", "me", "my": what you did yourself. */
  iCount: number;
  /** "we", "us", "our": the team. */
  weCount: number;
}

export function answerStats(text: string): AnswerStats {
  const t = text.trim();
  const words = t ? t.split(/\s+/).length : 0;
  return {
    words,
    seconds: Math.round((words / WORDS_PER_MINUTE) * 60),
    hasNumber: hasNumber(t),
    iCount: (t.match(/\b(I|me|my|I'm|I’ve|I've|I’m)\b/g) ?? []).length,
    weCount: (t.match(/\b(we|us|our|we're|we’re|we've|we’ve)\b/gi) ?? []).length,
  };
}

/** "45 sec", "1 min 20 sec". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s} sec`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  return rest ? `${m} min ${rest} sec` : `${m} min`;
}
