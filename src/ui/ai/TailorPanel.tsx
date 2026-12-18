import { type ReactNode } from 'react';
import { useAiReady } from '../../ai/store';
import { tailorToJob, type TailorResult } from '../../ai/tasks';
import { useResumeStore, useUiStore } from '../../state/store';
import { AlertCircle, AlertTriangle, Check, Lightbulb, Sparkles, Target } from '../Icons';
import { softInput } from '../fields/Fields';
import { btnGhost, btnPrimary, btnSecondary } from '../Modal';
import { useAiCall } from './aiBusy';
import { addSkillsWithToast, generateSkills } from './skills';

/** "Tailor to a job": compare the resume with a pasted job posting. */
export function TailorPanel() {
  const ready = useAiReady();
  const job = useResumeStore((s) => s.job);
  const setJob = useResumeStore((s) => s.setJob);
  const saved = useUiStore((s) => s.tailor);
  const setTailor = useUiStore((s) => s.setTailor);
  const openAiDialog = useUiStore((s) => s.openAiDialog);

  const ai = useAiCall();
  const compare = async () => {
    const result = await ai.call(
      {
        title: 'Comparing your resume with the job',
        steps: ['Reading the job posting…', 'Matching keywords with your resume…', 'Finding skills you could add…', 'Writing a tailored summary…'],
      },
      (cfg, signal) => tailorToJob(cfg, useResumeStore.getState().resume, job, { signal }),
    );
    if (!result) return;
    // Skills the resume already shows evidence of go straight into Skills (with Undo).
    const added = addSkillsWithToast(result.skillsToAdd, 'from the job posting');
    // Kept in the UI store, so the result survives switching tabs.
    setTailor({ result, job, added });
  };

  const result = saved?.result;
  const stale = !!saved && saved.job.trim() !== job.trim();

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto pb-24 lg:pb-4">
      <div className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 font-semibold text-stone-900"><Target className="text-stone-900" /> Tailor to a job</h2>
        <p className="mt-1 text-sm text-stone-600">
          Paste a job posting to see which keywords you already have, what’s missing, and a summary written for this job.
          Skills your experience already shows are added to your Skills section for you.
        </p>

        {!ready ? (
          <div className="mt-4 rounded-xl bg-stone-100/70 px-4 py-3 text-sm text-stone-700">
            <p>This needs an AI key from Claude, OpenAI, Gemini or OpenRouter.</p>
            <button type="button" onClick={() => openAiDialog({ kind: 'settings' })} className={`${btnPrimary} mt-3 h-9`}>
              <Sparkles /> Set up AI
            </button>
          </div>
        ) : null}

        <label htmlFor="job-posting" className="mt-4 mb-1 block text-sm font-medium text-stone-700">Job posting</label>
        <textarea
          id="job-posting"
          rows={8}
          value={job}
          onChange={(e) => setJob(e.target.value)}
          placeholder="Paste the full job description here: title, responsibilities and requirements."
          aria-describedby="job-posting-help"
          className={`${softInput} resize-y leading-relaxed`}
        />
        <p id="job-posting-help" className="mt-1 text-sm text-stone-500">Saved with this resume. Its cover letter uses it too.</p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void compare()} disabled={!ready || job.trim().length < 80} className={`${btnPrimary} h-9`}>
            <Sparkles /> {result ? 'Compare again' : 'Compare with my resume'}
          </button>
          {job.trim() && job.trim().length < 80 ? <span className="text-sm text-stone-500">Paste the full posting (a few sentences at least).</span> : null}
        </div>
        {ai.error ? (
          <p role="alert" className="mt-3 flex gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800"><AlertCircle className="mt-0.5 shrink-0" /> {ai.error}</p>
        ) : null}
        {stale ? (
          <p className="mt-3 text-sm text-amber-800">The posting has changed since this comparison. Compare again to update it.</p>
        ) : null}
      </div>

      {result ? <Results key={`${saved?.job.length}:${result.summary}`} result={result} added={saved?.added ?? []} /> : null}
    </div>
  );
}

function Results({ result, added }: { result: TailorResult; added: string[] }) {
  const resume = useResumeStore((s) => s.resume);
  const update = useResumeStore((s) => s.update);
  const showToast = useUiStore((s) => s.showToast);
  const requestFocus = useUiStore((s) => s.requestFocus);
  const have = new Set(resume.skills.flatMap((g) => g.items).map((s) => s.trim().toLowerCase()));
  // Skills that were added and are still there (Undo or editing may have removed them).
  const kept = added.filter((s) => have.has(s.toLowerCase()));
  const summaryUsed = resume.summary.trim() === result.summary.trim();

  return (
    <>
      {result.matchedKeywords.length ? (
        <Card title={`Keywords you already have (${result.matchedKeywords.length})`} icon={<Check className="text-sage-600" />}>
          <ul className="flex flex-wrap gap-1.5">
            {result.matchedKeywords.map((k) => (
              <li key={k} className="rounded-full bg-sage-50 px-2.5 py-1 text-sm text-sage-900">{k}</li>
            ))}
          </ul>
        </Card>
      ) : null}

      {result.missingKeywords.length ? (
        <Card title={`Missing from your resume (${result.missingKeywords.length})`} icon={<AlertTriangle className="text-amber-600" />}>
          <p className="mb-2 text-sm text-stone-500">Only add these if they are true for you. Employers check.</p>
          <ul className="space-y-2">
            {result.missingKeywords.map((m) => (
              <li key={m.keyword} className="text-sm">
                <span className="font-medium text-stone-900">{m.keyword}</span>
                {m.advice ? <span className="text-stone-600"> — {m.advice}</span> : null}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <Card title="Skills" icon={<Check className="text-sage-600" />}>
        {kept.length ? (
          <>
            <p className="mb-2 text-sm text-stone-500">Added to your Skills, because your experience already shows them:</p>
            <ul className="flex flex-wrap gap-1.5">
              {kept.map((s) => (
                <li key={s} className="inline-flex items-center gap-1 rounded-full bg-sage-50 px-2.5 py-1 text-sm text-sage-900"><Check /> {s}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-stone-500">
            {added.length ? 'The skills this comparison added are no longer in your Skills section.' : 'Nothing new to add: your Skills section already lists what your experience shows for this job.'}
          </p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void generateSkills()} className={`${btnSecondary} h-9`}>
            <Sparkles className="text-stone-900" /> Regenerate Skills for this job
          </button>
          <button type="button" className={`${btnGhost} h-9`} onClick={() => requestFocus('skills')}>Go to Skills</button>
        </div>
        <p className="mt-2 text-sm text-stone-500">Rewrites and regroups your whole Skills section in the posting’s words. You can undo it.</p>
      </Card>

      {result.summary ? (
        <Card title="Tailored summary" icon={<Sparkles className="text-stone-900" />}>
          <p className="text-sm leading-relaxed text-stone-800">{result.summary}</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {summaryUsed ? (
              <span className="inline-flex items-center gap-1 text-sm text-sage-700"><Check /> In use</span>
            ) : (
              <button
                type="button"
                className={`${btnSecondary} h-9`}
                onClick={() => {
                  const before = resume.summary;
                  update((d) => void (d.summary = result.summary), 'summary');
                  showToast('success', resume.summary.trim() ? 'Summary replaced.' : 'Summary added.', {
                    label: 'Undo',
                    run: () => update((d) => void (d.summary = before), 'summary'),
                  });
                }}
              >
                {resume.summary.trim() ? 'Replace my summary' : 'Use this summary'}
              </button>
            )}
            <button type="button" className={`${btnGhost} h-9`} onClick={() => requestFocus('summary', 'summary')}>Go to Summary</button>
          </div>
        </Card>
      ) : null}

      {result.tips.length ? (
        <Card title="Suggestions" icon={<Lightbulb className="text-stone-500" />}>
          <ul className="list-disc space-y-1.5 pl-5 text-sm text-stone-700">
            {result.tips.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </Card>
      ) : null}

      <p className="px-1 text-sm text-stone-500">
        Tip: “Improve with AI” under each job’s bullet points will also use this posting.
      </p>
    </>
  );
}

function Card({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
      <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-stone-900">{icon} {title}</h3>
      {children}
    </section>
  );
}
