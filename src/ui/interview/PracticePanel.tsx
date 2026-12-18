import { useEffect, useRef, useState } from 'react';
import { reviewPracticeAnswer } from '../../ai/tasks';
import { answerStats, canPractice, formatDuration, GROUPS, type AnswerFeedback, type InterviewQuestion } from '../../model/interview';
import { useResumeStore, useUiStore } from '../../state/store';
import { useAiCall } from '../ai/aiBusy';
import { softInput } from '../fields/Fields';
import { AlertCircle, AlertTriangle, Check, ChevronLeft, ChevronRight, Lightbulb, MessageCircle, Sparkles, Timer } from '../Icons';
import { btnGhost, btnIcon, btnPrimary, btnSecondary, btnSmGhost, btnSmPrimary, btnSmSecondary } from '../Modal';

/** Most answers should take 1 to 2 minutes to say. */
const LONG_SECONDS = 150;
const SHORT_SECONDS = 30;

/** Practice one question at a time: say it out loud with the timer, type it, and get feedback. */
export function PracticePanel() {
  const questions = useResumeStore((s) => s.interview.questions);
  const practiceId = useUiStore((s) => s.practiceId);
  const openPractice = useUiStore((s) => s.openPractice);
  // In the same order as the question list: group by group, so Next and the numbers follow it.
  const list = GROUPS.flatMap((g) => questions.filter((x) => x.group === g.id && canPractice(x)));
  const index = Math.max(0, list.findIndex((q) => q.id === practiceId));
  const q = list[index];

  if (!q) {
    return (
      <div className="grid flex-1 place-items-center rounded-[20px] border border-stone-200/60 bg-card p-8 text-center shadow-soft">
        <div className="max-w-xs">
          <MessageCircle className="mx-auto text-3xl text-stone-400" />
          <p className="mt-3 font-semibold text-stone-900">Practice your answers here</p>
          <p className="mt-1 text-sm text-stone-500">Make your question list first. Then pick a question and press Practice, or come back here.</p>
        </div>
      </div>
    );
  }

  const go = (i: number) => openPractice(list[(i + list.length) % list.length].id);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto rounded-[20px] border border-stone-200/60 bg-card shadow-soft">
      <div className="flex items-center gap-2 border-b border-stone-100 px-4 py-2.5">
        <button type="button" onClick={() => go(index - 1)} aria-label="Previous question" className={btnIcon}><ChevronLeft /></button>
        <label htmlFor="practice-pick" className="sr-only">Question to practice</label>
        <select
          id="practice-pick"
          value={q.id}
          onChange={(e) => openPractice(e.target.value)}
          className="min-w-0 flex-1 truncate rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-800 focus:ring-4 focus:ring-stone-900/10 focus:outline-none"
        >
          {GROUPS.filter((g) => g.id !== 'ask').map((g) => {
            const inGroup = list.filter((x) => x.group === g.id);
            return inGroup.length ? (
              <optgroup key={g.id} label={g.title}>
                {inGroup.map((x) => (
                  <option key={x.id} value={x.id}>{`${list.indexOf(x) + 1}. ${x.question}`}</option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
        <span className="shrink-0 text-sm text-stone-500 tabular-nums">{index + 1} of {list.length}</span>
        <button type="button" onClick={() => go(index + 1)} aria-label="Next question" className={btnIcon}><ChevronRight /></button>
      </div>
      <Practice key={q.id} q={q} onNext={list.length > 1 ? () => go(index + 1) : undefined} />
    </div>
  );
}

function Practice({ q, onNext }: { q: InterviewQuestion; onNext?: () => void }) {
  const updateInterview = useResumeStore((s) => s.updateInterview);
  const [showNotes, setShowNotes] = useState(false);
  const ai = useAiCall();
  const answer = q.practice?.answer ?? '';
  const stats = answerStats(answer);
  const feedback = q.practice?.feedback ?? null;
  const stale = !!feedback && q.practice?.feedbackFor.trim() !== answer.trim();
  const group = GROUPS.find((g) => g.id === q.group)!;

  const edit = (fn: (x: InterviewQuestion) => void) =>
    updateInterview((d) => {
      const x = d.questions.find((y) => y.id === q.id);
      if (x) fn(x);
    });

  const setAnswer = (text: string) =>
    edit((x) => {
      if (!text.trim() && !x.practice?.feedback) x.practice = null;
      else x.practice = { answer: text, feedback: x.practice?.feedback ?? null, feedbackFor: x.practice?.feedbackFor ?? '' };
    });

  const getFeedback = async () => {
    const { resume, job } = useResumeStore.getState();
    const text = answer;
    const fb = await ai.call(
      { title: 'Reading your answer', steps: ['Checking it answers the question…', 'Looking for what works and what to tighten…'] },
      (cfg, signal) => reviewPracticeAnswer(cfg, resume, job, q, text, { signal }),
    );
    if (!fb) return;
    edit((x) => void (x.practice = { answer: x.practice?.answer ?? text, feedback: fb, feedbackFor: text }));
  };

  return (
    <div className="space-y-4 p-5">
      <div>
        <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">{group.title}</p>
        <h3 className="mt-1 text-lg leading-snug font-bold tracking-tight text-stone-900">{q.question}</h3>
        {q.why ? <p className="mt-1.5 text-[13px] leading-relaxed text-stone-500">{q.why}</p> : null}
      </div>

      <Stopwatch />

      {q.notes.trim() ? (
        <div>
          <button type="button" onClick={() => setShowNotes((v) => !v)} aria-expanded={showNotes} className="text-sm font-medium text-stone-700 underline underline-offset-2 hover:text-stone-900">
            {showNotes ? 'Hide my talking points' : 'Peek at my talking points'}
          </button>
          {showNotes ? (
            <ul className="mt-2 space-y-1 rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-700">
              {q.notes.split('\n').map((l) => l.trim()).filter(Boolean).map((l, i) => <li key={i} className="list-inside list-disc">{l}</li>)}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div>
        <label htmlFor="practice-answer" className="mb-1 flex justify-between text-sm">
          <span className="font-medium text-stone-700">Your answer</span>
          <span className="text-stone-400">type it the way you’d say it</span>
        </label>
        <textarea
          id="practice-answer"
          rows={Math.min(14, Math.max(6, Math.ceil(answer.length / 60) + 1))}
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          placeholder="Say it out loud first, then type what you said. Or just type it."
          className={`${softInput} resize-y leading-relaxed`}
        />
        {stats.words ? <InstantChecks stats={stats} story={q.group === 'experience'} /> : null}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => void getFeedback()} disabled={stats.words < 15} className={feedback && !stale ? btnSecondary : btnPrimary}>
          <Sparkles /> {feedback ? 'Get new feedback' : 'Get feedback'}
        </button>
        {stats.words < 15 ? <span className="text-sm text-stone-500">Write a few sentences first.</span> : null}
        {onNext ? (
          <button type="button" onClick={onNext} className={`${btnGhost} ml-auto`}>
            Next question <ChevronRight />
          </button>
        ) : null}
      </div>

      {ai.error ? (
        <p role="alert" className="flex gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800"><AlertCircle className="mt-0.5 shrink-0" /> {ai.error}</p>
      ) : null}
      {feedback ? <FeedbackCard fb={feedback} stale={stale} /> : null}
    </div>
  );
}

/** Quick checks while typing, no AI: how long it takes to say, a number, and "I" versus "we". */
function InstantChecks({ stats, story }: { stats: ReturnType<typeof answerStats>; story: boolean }) {
  const long = stats.seconds > LONG_SECONDS;
  const short = stats.seconds < SHORT_SECONDS;
  const mostlyWe = stats.weCount > stats.iCount;
  const items: { ok: boolean; text: string }[] = [
    {
      ok: !long && !short,
      text: `About ${formatDuration(stats.seconds)} to say${long ? ': aim for under 2 minutes' : short ? ': most answers need 1 to 2 minutes' : ''}`,
    },
    { ok: stats.hasNumber, text: stats.hasNumber ? 'Has a number' : story ? 'No number yet: how many, how much or how fast?' : 'No number yet' },
  ];
  if (story || stats.weCount) {
    items.push({
      ok: !mostlyWe,
      text: mostlyWe ? `More “we” (${stats.weCount}) than “I” (${stats.iCount}): say what you did yourself` : `Says what you did (“I” ${stats.iCount}×)`,
    });
  }
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Quick checks">
      {items.map((it) => (
        <li key={it.text} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-sm ${it.ok ? 'bg-sage-50 text-sage-800' : 'bg-amber-50 text-amber-900'}`}>
          {it.ok ? <Check className="shrink-0 text-sage-600" /> : <AlertTriangle className="shrink-0 text-amber-600" />}
          {it.text}
        </li>
      ))}
    </ul>
  );
}

const VERDICT: Record<AnswerFeedback['answered'], { label: string; tone: string }> = {
  yes: { label: 'Answers the question', tone: 'bg-sage-100 text-sage-800' },
  partly: { label: 'Partly answers it', tone: 'bg-amber-100 text-amber-900' },
  no: { label: 'Misses the question', tone: 'bg-red-100 text-red-800' },
};

function FeedbackCard({ fb, stale }: { fb: AnswerFeedback; stale: boolean }) {
  const v = VERDICT[fb.answered];
  return (
    <section aria-label="Feedback on your answer" className={`space-y-3 rounded-2xl border border-stone-200/70 p-4 ${stale ? 'opacity-60' : ''}`}>
      {stale ? <p className="text-sm font-medium text-stone-600">You’ve changed your answer since this feedback.</p> : null}
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${v.tone}`}>{v.label}</span>
      </div>
      {fb.summary ? <p className="text-sm leading-relaxed text-stone-800">{fb.summary}</p> : null}
      {fb.strengths.length ? (
        <div>
          <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">What works</p>
          <ul className="mt-1.5 space-y-1.5">
            {fb.strengths.map((s, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-stone-700"><Check className="mt-1 shrink-0 text-sage-600" /> {s}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {fb.improve.length ? (
        <div>
          <p className="text-sm font-semibold tracking-wide text-stone-500 uppercase">To make it stronger</p>
          <ul className="mt-1.5 space-y-1.5">
            {fb.improve.map((s, i) => (
              <li key={i} className="flex gap-2 text-sm leading-relaxed text-stone-700"><Lightbulb className="mt-1 shrink-0 text-amber-600" /> {s}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/** A simple stopwatch for saying the answer out loud. */
function Stopwatch() {
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const startRef = useRef(0);

  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now() - elapsed * 1000;
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - startRef.current) / 1000)), 250);
    return () => window.clearInterval(t);
    // `elapsed` is read only when starting, so it isn't a dependency.
  }, [running]);

  const mm = Math.floor(elapsed / 60);
  const ss = String(elapsed % 60).padStart(2, '0');
  const over = elapsed > 120;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-stone-50 px-4 py-3">
      <Timer className={`shrink-0 text-lg ${over ? 'text-amber-600' : 'text-stone-500'}`} />
      <span className={`font-display text-2xl font-bold tabular-nums ${over ? 'text-amber-700' : 'text-stone-900'}`} aria-live="off">
        {mm}:{ss}
      </span>
      <span className="min-w-0 flex-1 text-sm text-stone-500">{over ? 'Over 2 minutes: time to wrap up.' : 'Say your answer out loud. Aim for 1 to 2 minutes.'}</span>
      <div className="flex gap-1.5">
        <button type="button" onClick={() => setRunning((r) => !r)} className={running ? btnSmSecondary : btnSmPrimary}>
          {running ? 'Pause' : elapsed ? 'Resume' : 'Start'}
        </button>
        {elapsed && !running ? (
          <button type="button" onClick={() => setElapsed(0)} className={btnSmGhost}>Reset</button>
        ) : null}
      </div>
    </div>
  );
}
