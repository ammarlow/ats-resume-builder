import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  askBulletQuestions,
  continueBullets,
  exampleAnswer,
  MAX_QUESTION_ROUNDS,
  summaryIntros,
  writeSummary,
  type AiQuestion,
  type BulletEntry,
  type QuestionAnswer,
} from '../../ai/tasks';
import { hasPlaceholders } from '../../model/placeholders';
import { useResumeStore, useUiStore } from '../../state/store';
import { AlertCircle, Check, Sparkles } from '../Icons';
import { btnGhost, btnPrimary, btnSecondary, Modal, ModalHeader } from '../Modal';
import { softInput } from '../fields/Fields';
import { useAiCall } from './aiBusy';

/**
 * "Write with AI" for bullet points and the summary.
 * Bullet points: your notes, then rounds of questions. Like an editor, the AI
 * asks follow-ups until your answers are clear (up to MAX_QUESTION_ROUNDS
 * rounds), then writes straight into the field.
 * Summary: no questions. Pick or type how it should introduce you, and the AI
 * writes the pitch from the resume.
 * Either way, the toast that follows offers Undo.
 */
export function AiSuggestDialog() {
  const dialog = useUiStore((s) => s.aiDialog);
  const close = useUiStore((s) => s.closeAiDialog);
  const open = dialog?.kind === 'bullets' || dialog?.kind === 'summary';
  return (
    <Modal open={open} onClose={close} labelledBy="ai-write-title" size="lg">
      {dialog?.kind === 'bullets' ? (
        <BulletsFlow key={dialog.id} section={dialog.section} id={dialog.id} onClose={close} />
      ) : dialog?.kind === 'summary' ? (
        <SummaryFlow onClose={close} />
      ) : null}
    </Modal>
  );
}

const fieldCls = `${softInput} resize-y leading-relaxed`;

/** What to say once new text is in place. */
function doneMessage(what: string, text: string): string {
  return hasPlaceholders(text)
    ? `${what} Numbers in “quotes” are best guesses: change them to your real figures.`
    : `${what} You can keep editing.`;
}

/* ------------------------------------------------------------------ */
/* Rounds of questions                                                 */
/* ------------------------------------------------------------------ */

interface Round {
  questions: AiQuestion[];
  answers: string[];
}

const ROUND_LABELS = ['Questions', 'Follow-up', 'Last details'];

/** An answer left exactly as the suggested example is marked, so its numbers stay in quotes. */
const toQa = (round: Round): QuestionAnswer[] =>
  round.questions.map((q, i) => {
    const answer = round.answers[i] ?? '';
    const example = exampleAnswer(q.hint);
    return { question: q.question, answer, suggested: !!example && answer.trim() === example };
  });

/** Question rounds for the bullet points. */
function useRounds() {
  const [rounds, setRounds] = useState<Round[]>([]);
  const current = rounds.length - 1;
  return {
    rounds,
    current,
    /** True when the next answers must lead to writing, with no more questions. */
    final: rounds.length >= MAX_QUESTION_ROUNDS,
    start: (questions: AiQuestion[]) => setRounds([{ questions, answers: questions.map(() => '') }]),
    add: (questions: AiQuestion[]) => setRounds((rs) => [...rs, { questions, answers: questions.map(() => '') }]),
    drop: () => setRounds((rs) => rs.slice(0, -1)),
    answer: (i: number, v: string) =>
      setRounds((rs) => rs.map((r, k) => (k === rs.length - 1 ? { ...r, answers: r.answers.map((x, j) => (j === i ? v : x)) } : r))),
    qa: () => rounds.flatMap(toQa),
  };
}

function Stepper({ rounds, onNotes }: { rounds: number; onNotes: boolean }) {
  const labels = ['Your notes', ...ROUND_LABELS.slice(0, Math.max(1, rounds))];
  const at = onNotes ? 0 : rounds;
  return (
    <ol className="mt-5 flex items-center gap-2 text-sm" aria-label="Steps">
      {labels.map((label, i) => {
        const done = i < at;
        const current = i === at;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={current ? 'step' : undefined}>
            {i > 0 ? <span className="h-px w-4 bg-stone-300 sm:w-8" aria-hidden="true" /> : null}
            <span
              className={`grid size-5 place-items-center rounded-full text-[13px] font-semibold ${
                current ? 'bg-primary text-white' : done ? 'bg-stone-200 text-stone-800' : 'bg-stone-100 text-stone-500'
              }`}
            >
              {done ? <Check /> : i + 1}
            </span>
            {/* On phones only the current step is named, so the row fits on one line. */}
            <span className={`whitespace-nowrap ${current ? 'font-semibold text-stone-900' : 'hidden text-stone-500 sm:inline'}`}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

function JobToggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const job = useResumeStore((s) => s.job.trim());
  if (!job) return null;
  return (
    <label className="mt-3 flex items-center gap-2 text-sm text-stone-700">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="size-4 rounded border-stone-300 accent-primary" />
      Tailor to the job posting saved for this resume
    </label>
  );
}

function ErrorBox({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="mt-4 flex gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
      <AlertCircle className="mt-0.5 shrink-0" /> {text}
    </p>
  );
}

function Footer({ children }: { children: ReactNode }) {
  return <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}

function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-block rounded-md border border-stone-300 border-b-2 bg-card px-1.5 font-sans text-[13px] leading-4 font-semibold text-stone-600">
      {children}
    </kbd>
  );
}

function QuestionsStep({ round, onAnswer }: { round: Round; onAnswer: (i: number, v: string) => void }) {
  return (
    <ol className="mt-5 space-y-4">
      {round.questions.map((q, i) => {
        const example = exampleAnswer(q.hint);
        const empty = !(round.answers[i] ?? '').trim();
        return (
          <li key={i}>
            <label htmlFor={`ai-q-${i}`} className="mb-1 block text-sm font-medium text-stone-800">
              {i + 1}. {q.question}
            </label>
            <textarea
              id={`ai-q-${i}`}
              rows={2}
              autoFocus={i === 0}
              value={round.answers[i] ?? ''}
              onChange={(e) => onAnswer(i, e.target.value)}
              // Tab in an empty box fills in the example; in a filled box it moves on as usual.
              onKeyDown={(e) => {
                if (e.key !== 'Tab' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || !example || !empty) return;
                e.preventDefault();
                onAnswer(i, example);
              }}
              aria-describedby={example && empty ? `ai-q-${i}-tip` : undefined}
              placeholder={q.hint || 'Your answer (optional)'}
              className={fieldCls}
            />
            {example && empty ? (
              <p id={`ai-q-${i}-tip`} className="mt-1 flex justify-end">
                {/* Out of the tab order: the Tab key itself does this. Here for mouse and touch. */}
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onAnswer(i, example);
                    document.getElementById(`ai-q-${i}`)?.focus();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-sm font-medium text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-800"
                >
                  <Kbd>Tab</Kbd> Use the example
                </button>
              </p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/** The overlay text while answers are read: the AI may ask more or write. */
function readingOverlay(what: string, final: boolean) {
  return final
    ? { title: `Writing your ${what}`, steps: ['Reading your answers…', `Writing your ${what}…`, 'Almost done…'] }
    : { title: 'Reading your answers', steps: ['Reading your answers…', 'Checking whether anything is still unclear…', `Writing your ${what}…`] };
}

/* ------------------------------------------------------------------ */
/* Bullet points                                                       */
/* ------------------------------------------------------------------ */

function BulletsFlow({ section, id, onClose }: { section: 'experience' | 'projects'; id: string; onClose: () => void }) {
  const update = useResumeStore((s) => s.update);
  const showToast = useUiStore((s) => s.showToast);
  const requestFocus = useUiStore((s) => s.requestFocus);
  const job = useResumeStore((s) => s.job);
  const entry = useResumeStore((s) =>
    section === 'experience' ? s.resume.experience.find((e) => e.id === id) : s.resume.projects.find((p) => p.id === id),
  );
  const ai = useAiCall();
  const q = useRounds();

  const [onNotes, setOnNotes] = useState(true);
  const [notes, setNotes] = useState(() => (entry?.bullets ?? []).map((b) => b.trim()).filter(Boolean).join('\n'));
  const [useJob, setUseJob] = useState(!!job.trim());

  if (!entry) return null;
  const isJob = section === 'experience';
  const label = isJob
    ? [(entry as { title: string }).title, (entry as { company: string }).company].filter(Boolean).join(' · ')
    : (entry as { name: string }).name;
  const target = (): BulletEntry => {
    const r = useResumeStore.getState().resume;
    return isJob
      ? { kind: 'experience', entry: r.experience.find((e) => e.id === id)! }
      : { kind: 'project', entry: r.projects.find((p) => p.id === id)! };
  };
  const jobText = useJob ? job : undefined;
  const hadBullets = entry.bullets.some((b) => b.trim());
  const path = `${section}.${id}.bullets`;

  const setBullets = (list: string[]) =>
    update((d) => {
      const x = (isJob ? d.experience : d.projects).find((y) => y.id === id);
      if (x) x.bullets = list;
    }, path);

  const ask = async () => {
    const qs = await ai.call(
      { title: 'Reading your notes', steps: ['Reading your notes…', 'Thinking of questions that bring out your results…', 'Almost ready…'] },
      (cfg, signal) => askBulletQuestions(cfg, target(), notes, jobText, { signal }),
    );
    if (!qs) return;
    q.start(qs);
    setOnNotes(false);
  };

  const next = async () => {
    const qa = q.qa();
    if (!notes.trim() && !qa.some((x) => x.answer.trim())) {
      ai.setError('Answer at least one question, so there’s something to write about.');
      return;
    }
    const out = await ai.call(readingOverlay('bullet points', q.final), (cfg, signal) =>
      continueBullets(cfg, target(), notes, qa, jobText, { signal, final: q.final }),
    );
    if (!out) return;
    if (out.kind === 'ask') {
      q.add(out.questions);
      return;
    }
    const bullets = out.result.bullets;
    const before = [...(target().entry?.bullets ?? [])];
    setBullets(bullets);
    onClose();
    requestFocus(section, path);
    showToast('success', doneMessage(hadBullets ? 'Bullet points updated.' : 'Bullet points added.', bullets.join('\n')), {
      label: 'Undo',
      run: () => setBullets(before),
    });
  };

  const back = () => {
    ai.setError(null);
    if (q.rounds.length > 1) q.drop();
    else setOnNotes(true);
  };

  return (
    <div className="p-6">
      <ModalHeader id="ai-write-title" icon={<Sparkles />} title={hadBullets ? 'Improve bullet points' : 'Write bullet points'} sub={label || (isJob ? 'This job' : 'This project')} />
      <Stepper rounds={q.rounds.length} onNotes={onNotes} />

      {onNotes ? (
        <>
          <div className="mt-5">
            <label htmlFor="ai-notes" className="mb-1 block text-sm font-medium text-stone-800">What did you do here?</label>
            <textarea
              id="ai-notes"
              rows={5}
              autoFocus
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder={isJob ? 'Rough notes are fine, one per line, e.g.\nDevelop a finance tracker mobile app\nManage monthly reports for the sales team' : 'Rough notes are fine, one per line, e.g.\nBuilt a finance tracker app with React Native'}
              className={fieldCls}
            />
            <p className="mt-1 text-sm text-stone-500">
              You’ll get a few questions, plus follow-ups if anything is still unclear. Then your bullet points are written
              {hadBullets ? ' and replace the current ones. You can undo it.' : ' straight into this ' + (isJob ? 'job.' : 'project.')}
            </p>
          </div>
          <JobToggle value={useJob} onChange={setUseJob} />
          <ErrorBox text={ai.error} />
          <Footer>
            <button type="button" onClick={onClose} className={btnGhost}>Cancel</button>
            <button type="button" onClick={() => void ask()} className={btnPrimary}><Sparkles /> Ask me questions</button>
          </Footer>
        </>
      ) : (
        <>
          <QuestionsStep key={q.current} round={q.rounds[q.current]} onAnswer={q.answer} />
          <ErrorBox text={ai.error} />
          <Footer>
            <button type="button" onClick={back} className={btnGhost}>Back</button>
            {q.current === 0 ? (
              <button type="button" onClick={() => void ask()} className={btnSecondary}>Ask different questions</button>
            ) : null}
            <button type="button" onClick={() => void next()} className={btnPrimary}>
              <Sparkles /> {q.final ? 'Write bullet points' : 'Continue'}
            </button>
          </Footer>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Summary                                                             */
/* ------------------------------------------------------------------ */

function SummaryFlow({ onClose }: { onClose: () => void }) {
  const current = useResumeStore((s) => s.resume.summary);
  const update = useResumeStore((s) => s.update);
  const showToast = useUiStore((s) => s.showToast);
  const requestFocus = useUiStore((s) => s.requestFocus);
  const job = useResumeStore((s) => s.job);
  const ai = useAiCall();

  // Opening lines built from the resume, no AI needed. The first one is filled in to start.
  const [options] = useState(() => summaryIntros(useResumeStore.getState().resume));
  const [intro, setIntro] = useState(options[0] ?? '');
  const [useJob, setUseJob] = useState(!!job.trim());
  const had = !!current.trim();
  const jobText = useJob ? job : undefined;

  // The dialog focuses its first button (a suggestion) when it opens; start in the text box instead,
  // so Enter writes the summary straight away.
  const introRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const el = introRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
    return () => cancelAnimationFrame(id);
  }, []);

  const setSummary = (text: string) => update((d) => void (d.summary = text), 'summary');

  const write = async () => {
    const out = await ai.call(
      {
        title: had ? 'Improving your summary' : 'Writing your summary',
        steps: ['Reading your resume…', 'Picking your strongest achievements…', 'Writing your pitch…'],
      },
      (cfg, signal) => writeSummary(cfg, useResumeStore.getState().resume, jobText, { signal }, intro),
    );
    if (!out) return;
    const before = useResumeStore.getState().resume.summary;
    setSummary(out);
    onClose();
    requestFocus('summary', 'summary');
    showToast('success', doneMessage(had ? 'Summary updated.' : 'Summary added.', out), { label: 'Undo', run: () => setSummary(before) });
  };

  return (
    <form
      className="p-6"
      onSubmit={(e) => {
        e.preventDefault();
        void write();
      }}
    >
      <ModalHeader
        id="ai-write-title"
        icon={<Sparkles />}
        title={had ? 'Improve my summary' : 'Write my summary'}
        sub={`Your pitch to the hiring manager, written from your resume${jobText ? ' for the saved job posting' : ''}`}
      />

      {had ? (
        <div className="mt-5 rounded-xl bg-stone-100/70 px-3 py-2 text-sm text-stone-700">
          <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">Your current summary</p>
          <p className="mt-1">{current}</p>
        </div>
      ) : null}

      <div className={had ? 'mt-4' : 'mt-5'}>
        <label htmlFor="ai-summary-intro" className="mb-1 block text-sm font-medium text-stone-800">
          How should it introduce you?
        </label>
        {options.length ? (
          <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Suggestions from your resume">
            {options.map((o) => {
              const on = intro.trim().toLowerCase() === o.toLowerCase();
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setIntro(o)}
                  className={`inline-flex items-center gap-1 rounded-2xl border px-3 py-1 text-left text-sm transition-colors ${
                    on
                      ? 'border-primary bg-primary font-medium text-white'
                      : 'border-stone-300 bg-card text-stone-700 hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900'
                  }`}
                >
                  {on ? <Check className="shrink-0" /> : null}
                  {o}
                </button>
              );
            })}
          </div>
        ) : null}
        <input
          id="ai-summary-intro"
          ref={introRef}
          value={intro}
          onChange={(e) => setIntro(e.target.value)}
          placeholder="e.g. Software engineer with 5 years of experience"
          aria-describedby="ai-summary-intro-help"
          className={softInput}
        />
        <p id="ai-summary-intro-help" className="mt-1 text-sm text-stone-500">
          {options.length ? 'Pick one or write your own.' : 'Write a few words, or leave it empty.'} AI writes the rest from your resume
          {had ? ' and replaces the current summary. You can undo it.' : ' and adds it straight to your resume.'}
        </p>
      </div>
      <JobToggle value={useJob} onChange={setUseJob} />
      <ErrorBox text={ai.error} />
      <Footer>
        <button type="button" onClick={onClose} className={btnGhost}>Cancel</button>
        <button type="submit" className={btnPrimary}><Sparkles /> {had ? 'Rewrite my summary' : 'Write my summary'}</button>
      </Footer>
    </form>
  );
}
