import { useState, type ReactNode } from 'react';
import { useAiReady } from '../../ai/store';
import { writeCoverLetter } from '../../ai/tasks';
import { isResumeEmpty } from '../../model/factories';
import { CLOSINGS, greetingFor, wordCount, type CoverLetter } from '../../model/letter';
import { hasPlaceholders } from '../../model/placeholders';
import { useResumeStore, useUiStore } from '../../state/store';
import { useAiCall } from '../ai/aiBusy';
import { fieldId, softInput, TextArea, TextField } from '../fields/Fields';
import { AlertCircle, AlertTriangle, Mail, Sparkles } from '../Icons';
import { btnPrimary } from '../Modal';

/** The cover letter editor: AI drafting on top, the letter itself below. */
export function CoverLetterPane() {
  // Start fresh for each resume, so a note typed for one job doesn't carry over to another.
  const activeId = useResumeStore((s) => s.activeId);
  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      <WriteWithAi key={activeId} />
      <LetterFields />
    </div>
  );
}

function Card({ title, icon, sub, children }: { title: string; icon: ReactNode; sub?: string; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
      <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-stone-900">{icon} {title}</h2>
      {sub ? <p className="mt-1 text-[13px] leading-relaxed text-stone-500">{sub}</p> : null}
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

function WriteWithAi() {
  const ready = useAiReady();
  const job = useResumeStore((s) => s.job);
  const setJob = useResumeStore((s) => s.setJob);
  const hasBody = useResumeStore((s) => !!s.letter.body.trim());
  const resumeEmpty = useResumeStore((s) => isResumeEmpty(s.resume));
  const updateLetter = useResumeStore((s) => s.updateLetter);
  const openAiDialog = useUiStore((s) => s.openAiDialog);
  const showToast = useUiStore((s) => s.showToast);
  const [notes, setNotes] = useState('');
  const ai = useAiCall();
  const shortJob = job.trim().length < 80;

  const write = async () => {
    const { resume, letter } = useResumeStore.getState();
    const draft = await ai.call(
      {
        title: hasBody ? 'Rewriting your cover letter' : 'Writing your cover letter',
        steps: ['Reading the job posting…', 'Matching your experience to what they need…', 'Writing your letter…'],
      },
      (cfg, signal) => writeCoverLetter(cfg, resume, job, { signal }, { notes, current: letter.body }),
    );
    if (!draft) return;
    const before = useResumeStore.getState().letter;
    const body = draft.paragraphs.join('\n\n');
    updateLetter((d) => {
      d.body = body;
      // Keep what the person typed; fill in only what's empty.
      if (!d.company.trim()) d.company = draft.company;
      if (!d.recipient.trim()) d.recipient = draft.recipient;
    });
    document.getElementById(fieldId('letter.body'))?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    showToast(
      'success',
      `${before.body.trim() ? 'Cover letter rewritten.' : 'Cover letter written.'} ${
        hasPlaceholders(body) ? 'Numbers in “quotes” are best guesses: change them to your real figures.' : 'Read it through and make it sound like you.'
      }`,
      { label: 'Undo', run: () => updateLetter((d) => void Object.assign(d, before as CoverLetter)) },
    );
  };

  return (
    <Card title="Write it with AI" icon={<Sparkles className="text-stone-900" />} sub="From your resume, for one job: about 300 words that you can edit.">
      {!ready ? (
        <div className="rounded-xl bg-stone-100/70 px-4 py-3 text-sm text-stone-700">
          <p>This needs an AI key from Claude, OpenAI, Gemini or OpenRouter. You can also write the letter yourself below.</p>
          <button type="button" onClick={() => openAiDialog({ kind: 'settings' })} className={`${btnPrimary} mt-3 h-9`}>
            <Sparkles /> Set up AI
          </button>
        </div>
      ) : null}
      <div>
        <label htmlFor="letter-job" className="mb-1 block text-sm font-medium text-stone-700">Job posting</label>
        <textarea
          id="letter-job"
          rows={5}
          value={job}
          onChange={(e) => setJob(e.target.value)}
          placeholder="Paste the full job description: title, company, responsibilities and requirements."
          aria-describedby="letter-job-help"
          className={`${softInput} resize-y leading-relaxed`}
        />
        <p id="letter-job-help" className="mt-1 text-sm text-stone-500">Saved with this resume. “Tailor to job” uses it too.</p>
      </div>
      <div>
        <label htmlFor="letter-notes" className="mb-1 flex justify-between text-sm">
          <span className="font-medium text-stone-700">Anything you want to mention?</span>
          <span className="text-stone-400">optional</span>
        </label>
        <input
          id="letter-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. I’ve used their app for years, and I’m moving to Austin in March"
          className={softInput}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={() => void write()} disabled={!ready || shortJob || resumeEmpty} className={`${btnPrimary} h-9`}>
          <Sparkles /> {hasBody ? 'Rewrite my cover letter' : 'Write my cover letter'}
        </button>
        <span className="text-sm text-stone-500">
          {resumeEmpty
            ? 'Fill in your resume first: the letter is written from it.'
            : shortJob
              ? 'Paste the job posting first (a few sentences at least).'
              : hasBody
                ? 'It improves your current letter. You can undo it.'
                : null}
        </span>
      </div>
      {ai.error ? (
        <p role="alert" className="flex gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800"><AlertCircle className="mt-0.5 shrink-0" /> {ai.error}</p>
      ) : null}
    </Card>
  );
}

function LetterFields() {
  const letter = useResumeStore((s) => s.letter);
  const hasName = useResumeStore((s) => !!s.resume.contact.fullName.trim());
  const updateLetter = useResumeStore((s) => s.updateLetter);
  const setDocMode = useUiStore((s) => s.setDocMode);
  const requestFocus = useUiStore((s) => s.requestFocus);
  const set = (key: keyof CoverLetter) => (v: string) => updateLetter((d) => void (d[key] = v));
  const words = wordCount(letter.body);

  return (
    <Card title="Cover letter" icon={<Mail className="text-stone-900" />} sub="Uses your resume’s name, contact details and template, so the two look like a set.">
      {!hasName ? (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" />
          <p>
            Add your name and contact details to the resume: the letter shows them at the top.{' '}
            <button
              type="button"
              className="font-medium underline underline-offset-2"
              onClick={() => {
                setDocMode('resume');
                requestFocus('contact', 'contact.fullName');
              }}
            >
              Go to contact details
            </button>
          </p>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <TextField label="Company" path="letter.company" value={letter.company} onChange={set('company')} placeholder="e.g. Acme Inc." hint="optional" />
        <TextField label="Hiring manager" path="letter.recipient" value={letter.recipient} onChange={set('recipient')} placeholder="e.g. Ms. Priya Shah" hint="optional" />
      </div>
      <TextArea
        label="Letter"
        path="letter.body"
        value={letter.body}
        onChange={set('body')}
        hint="blank line between paragraphs"
        minRows={12}
        placeholder={'Leave a blank line between paragraphs.\n\nThe greeting and your sign-off are added for you.'}
        help={
          <>
            <span className={words > 450 ? 'font-medium text-amber-800' : ''}>{words} word{words === 1 ? '' : 's'}</span>
            {' · '}Aim for 250 to 400. It opens with “{greetingFor(letter)}” and ends with your sign-off and name.
          </>
        }
      />
      <TextField label="Sign-off" path="letter.closing" value={letter.closing} onChange={set('closing')} placeholder="Sincerely," list="letter-closings" className="sm:max-w-[50%]" />
      <datalist id="letter-closings">
        {CLOSINGS.map((c) => <option key={c} value={c} />)}
      </datalist>
    </Card>
  );
}
