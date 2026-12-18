import { useMemo, type ReactNode } from 'react';
import { useAiReady } from '../../ai/store';
import type { ResumeReview, ReviewImprovement, ReviewWhere } from '../../ai/tasks';
import { hasPlaceholders } from '../../model/placeholders';
import type { Resume, SectionId } from '../../model/resume';
import { useResumeStore, useUiStore } from '../../state/store';
import { AlertCircle, Award, Check, Lightbulb, Sparkles } from '../Icons';
import { btnPrimary } from '../Modal';
import { ReadinessRing } from '../Readiness';
import { reviewSignature, startReview } from './review';

/** "AI review": a recruiter-style score and the changes that would help most. */
export function ReviewPanel() {
  const ready = useAiReady();
  const job = useResumeStore((s) => s.job);
  const review = useUiStore((s) => s.review);
  const error = useUiStore((s) => s.reviewError);
  const withJob = useUiStore((s) => s.reviewWithJob);
  const setWithJob = useUiStore((s) => s.setReviewWithJob);
  const openAiDialog = useUiStore((s) => s.openAiDialog);
  const resume = useResumeStore((s) => s.resume);
  const pageCount = useUiStore((s) => s.pageCount);
  const sig = useMemo(() => reviewSignature(resume, pageCount, withJob ? job : ''), [resume, pageCount, withJob, job]);
  const stale = !!review && review.sig !== sig;

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto pb-24 lg:pb-4">
      <div className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 font-semibold text-stone-900"><Award className="text-stone-900" /> AI review</h2>
        <p className="mt-1 text-sm text-stone-600">
          See how your resume measures up against strong resumes from people hired at top companies, and which changes would close the gap.
        </p>

        {!ready ? (
          <div className="mt-4 rounded-xl bg-stone-100/70 px-4 py-3 text-sm text-stone-700">
            <p>This needs an AI key from Claude, OpenAI, Gemini or OpenRouter.</p>
            <button type="button" onClick={() => openAiDialog({ kind: 'settings' })} className={`${btnPrimary} mt-3 h-9`}>
              <Sparkles /> Set up AI
            </button>
          </div>
        ) : null}

        {job.trim() ? (
          <label className="mt-4 flex items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={withJob} onChange={(e) => setWithJob(e.target.checked)} className="size-4 rounded border-stone-300 accent-primary" />
            Review it for the job posting saved in “Tailor to a job”
          </label>
        ) : null}

        <button type="button" onClick={() => void startReview()} disabled={!ready} className={`${btnPrimary} mt-4 h-9`}>
          <Sparkles /> {review ? 'Review again' : 'Review my resume'}
        </button>
        {error ? (
          <p role="alert" className="mt-3 flex gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800"><AlertCircle className="mt-0.5 shrink-0" /> {error}</p>
        ) : null}
        {stale ? (
          <p className="mt-3 text-sm text-amber-800">Your resume has changed since this review. Review again to see your new score.</p>
        ) : null}
      </div>

      {review ? <Results review={review.result} resume={resume} /> : null}

      <p className="px-1 text-sm text-stone-500">Your name and contact details are never sent, only whether each one is filled in.</p>
    </div>
  );
}

function band(score: number): string {
  if (score >= 90) return 'Stands out';
  if (score >= 75) return 'Strong';
  if (score >= 60) return 'Solid start';
  return 'Room to grow';
}

const PRIORITY: Record<ReviewImprovement['priority'], { label: string; cls: string }> = {
  high: { label: 'Do this first', cls: 'bg-primary text-white' },
  medium: { label: 'Worth doing', cls: 'bg-amber-50 text-amber-800' },
  low: { label: 'Nice touch', cls: 'bg-stone-100 text-stone-600' },
};

const SECTION_LABELS: Record<ReviewWhere['section'], string> = {
  contact: 'Contact details',
  summary: 'Summary',
  experience: 'Work experience',
  education: 'Education',
  skills: 'Skills',
  projects: 'Projects',
  certifications: 'Certifications',
  languages: 'Languages',
};

/** Where "Go to" should jump, and what to call it. */
function placeOf(w: ReviewWhere, r: Resume): { section: SectionId | 'contact'; path?: string; label: string } {
  if ('id' in w && w.id) {
    if (w.section === 'experience') {
      const e = r.experience.find((x) => x.id === w.id);
      if (e) return { section: 'experience', path: `experience.${e.id}.bullets`, label: e.title || e.company || 'this job' };
    }
    if (w.section === 'projects') {
      const p = r.projects.find((x) => x.id === w.id);
      if (p) return { section: 'projects', path: `projects.${p.id}.bullets`, label: p.name || 'this project' };
    }
    if (w.section === 'education') {
      const e = r.education.find((x) => x.id === w.id);
      if (e) return { section: 'education', path: `education.${e.id}.school`, label: e.school || 'this school' };
    }
  }
  if (w.section === 'summary') return { section: 'summary', path: 'summary', label: 'Summary' };
  return { section: w.section, label: SECTION_LABELS[w.section] };
}

const smallBtn = 'inline-flex h-8 max-w-full items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors';

function Results({ review, resume }: { review: ResumeReview; resume: Resume }) {
  const requestFocus = useUiStore((s) => s.requestFocus);
  const openAiDialog = useUiStore((s) => s.openAiDialog);

  return (
    <>
      <Card>
        <div className="flex items-center gap-4">
          <div className="relative grid shrink-0 place-items-center">
            <ReadinessRing pct={review.score} size={76} stroke={7} />
            <span className="absolute inset-0 grid place-items-center">
              <span className="text-center leading-none">
                <span className="block font-display text-2xl font-bold text-stone-900 tabular-nums">{review.score}</span>
                <span className="block text-[12px] text-stone-500">of 100</span>
              </span>
            </span>
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{band(review.score)}</p>
            {review.verdict ? <p className="mt-0.5 font-display text-[15px] leading-snug font-bold text-stone-900">{review.verdict}</p> : null}
          </div>
        </div>
        {review.benchmark ? (
          <div className="mt-4 rounded-xl bg-stone-100/70 px-3 py-2.5">
            <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">Next to strong resumes at top companies</p>
            <p className="mt-1 text-sm text-stone-700">{review.benchmark}</p>
          </div>
        ) : null}
        {review.areas.length ? (
          <ul className="mt-4 space-y-3">
            {review.areas.map((a) => (
              <li key={a.id}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="font-medium text-stone-800">{a.label}</span>
                  <span className="text-sm text-stone-500 tabular-nums">{a.score}/10</span>
                </div>
                <div
                  className="mt-1 h-1.5 overflow-hidden rounded-full bg-stone-100"
                  role="progressbar"
                  aria-label={a.label}
                  aria-valuenow={a.score}
                  aria-valuemin={0}
                  aria-valuemax={10}
                >
                  <div className={`h-full rounded-full ${a.score >= 9 ? 'bg-sage-600' : 'bg-stone-800'}`} style={{ width: `${a.score * 10}%` }} />
                </div>
                {a.note ? <p className="mt-1 text-sm leading-relaxed text-stone-600">{a.note}</p> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </Card>

      {review.strengths.length ? (
        <Card title="What’s already working" icon={<Check className="text-sage-600" />}>
          <ul className="space-y-1.5">
            {review.strengths.map((s) => (
              <li key={s} className="flex gap-2 text-sm text-stone-700"><Check className="mt-1 shrink-0 text-sage-600" /> {s}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {review.improvements.length ? (
        <Card title="What would make it stronger" icon={<Lightbulb className="text-stone-900" />}>
          <ol className="space-y-2.5">
            {review.improvements.map((m, i) => {
              const place = m.where ? placeOf(m.where, resume) : null;
              const canWrite =
                (m.where?.section === 'experience' || m.where?.section === 'projects') && 'id' in m.where && !!place?.path
                  ? { kind: 'bullets' as const, section: m.where.section, id: m.where.id! }
                  : m.where?.section === 'summary'
                    ? { kind: 'summary' as const }
                    : null;
              const p = PRIORITY[m.priority];
              return (
                <li key={i} className="rounded-2xl border border-stone-200/70 bg-page/70 p-3.5">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[13px] font-semibold ${p.cls}`}>{p.label}</span>
                  {m.title ? <p className="mt-1.5 text-sm font-semibold text-stone-900">{m.title}</p> : null}
                  {m.detail ? <p className="mt-0.5 text-sm leading-relaxed text-stone-600">{m.detail}</p> : null}
                  {m.example ? (
                    <p className="mt-2 rounded-xl border-l-2 border-stone-300 bg-card px-3 py-2 text-sm text-stone-800">
                      <span className="mb-0.5 block text-[13px] font-semibold tracking-wide text-stone-500 uppercase">For example</span>
                      {m.example}
                    </p>
                  ) : null}
                  {place || canWrite ? (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {place ? (
                        <button
                          type="button"
                          onClick={() => requestFocus(place.section, place.path)}
                          className={`${smallBtn} border border-stone-300 bg-card text-stone-700 hover:bg-stone-100`}
                        >
                          <span className="truncate">Go to {place.label}</span>
                        </button>
                      ) : null}
                      {canWrite ? (
                        <button
                          type="button"
                          onClick={() => openAiDialog(canWrite)}
                          className={`${smallBtn} bg-primary text-white hover:bg-primary-hover`}
                        >
                          <Sparkles className="shrink-0" /> Improve with AI
                        </button>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ol>
          {review.improvements.some((m) => hasPlaceholders(m.example)) ? (
            <p className="mt-3 text-sm text-stone-500">Numbers in “quotes” in the examples are placeholders for your real figures.</p>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

function Card({ title, icon, children }: { title?: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
      {title ? <h3 className="mb-2.5 flex items-center gap-1.5 text-sm font-semibold text-stone-900">{icon} {title}</h3> : null}
      {children}
    </section>
  );
}
