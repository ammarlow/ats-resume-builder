import { useState, type FormEvent, type ReactNode } from 'react';
import { draftTalkingPoints, suggestInterviewQuestions } from '../../ai/tasks';
import { isResumeEmpty } from '../../model/factories';
import { canPractice, GROUPS, newQuestion, type InterviewPrep, type InterviewQuestion, type QuestionGroup } from '../../model/interview';
import { hasPlaceholders } from '../../model/placeholders';
import { useResumeStore, useUiStore } from '../../state/store';
import { useAiCall } from '../ai/aiBusy';
import { softInput, TextArea } from '../fields/Fields';
import { AlertCircle, AlertTriangle, ChevronDown, MessageCircle, Plus, Sparkles, Trash } from '../Icons';
import { btnIcon, btnPrimary, btnSecondary, btnSmPrimary, btnSmSecondary } from '../Modal';

/** Interview prep: the job posting and question list on top, each question with its talking points below. */
export function InterviewPane() {
  const activeId = useResumeStore((s) => s.activeId);
  const count = useResumeStore((s) => s.interview.questions.length);
  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      <PrepSetup key={activeId} />
      {count ? GROUPS.map((g) => <GroupCard key={`${activeId}:${g.id}`} group={g.id} />) : null}
    </div>
  );
}

function Card({ title, icon, sub, action, children }: { title: string; icon?: ReactNode; sub?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-[20px] border border-stone-200/60 bg-card p-5 shadow-soft">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-[15px] font-bold tracking-tight text-stone-900">{icon} {title}</h2>
          {sub ? <p className="mt-1 text-[13px] leading-relaxed text-stone-500">{sub}</p> : null}
        </div>
        {action}
      </div>
      <div className="mt-4 space-y-3">{children}</div>
    </section>
  );
}

const ALERT = 'flex gap-2 rounded-xl px-3 py-2 text-sm';

function PrepSetup() {
  const job = useResumeStore((s) => s.job);
  const setJob = useResumeStore((s) => s.setJob);
  const prep = useResumeStore((s) => s.interview);
  const resumeEmpty = useResumeStore((s) => isResumeEmpty(s.resume));
  const updateInterview = useResumeStore((s) => s.updateInterview);
  const showToast = useUiStore((s) => s.showToast);
  const ai = useAiCall();
  const has = prep.questions.length > 0;
  const jobChanged = has && prep.job.trim() !== job.trim();
  const shortJob = job.trim().length > 0 && job.trim().length < 80;

  const restore = (before: InterviewPrep) => () => updateInterview((d) => void Object.assign(d, before));

  const makeList = async () => {
    const worked = prep.questions.some((q) => q.notes.trim() || q.practice);
    if (worked && !window.confirm('Make a new question list? Your notes and practice answers go with the old list. You can undo this right after.')) return;
    const { resume } = useResumeStore.getState();
    const drafts = await ai.call(
      { title: 'Preparing your interview questions', steps: ['Reading the job posting…', 'Matching it to your experience…', 'Writing likely questions…'] },
      (cfg, signal) => suggestInterviewQuestions(cfg, resume, job, { signal }),
    );
    if (!drafts) return;
    const before = useResumeStore.getState().interview;
    updateInterview((d) => {
      d.questions = drafts.map((q) => newQuestion(q));
      d.job = job;
    });
    showToast('success', `${drafts.length} questions ready. Open one to add your talking points, or practice it.`, has ? { label: 'Undo', run: restore(before) } : undefined);
  };

  const addMore = async () => {
    const { resume, interview } = useResumeStore.getState();
    const existing = interview.questions.map((q) => q.question);
    const drafts = await ai.call(
      { title: 'Finding more questions', steps: ['Looking at what you have…', 'Writing new questions…'] },
      (cfg, signal) => suggestInterviewQuestions(cfg, resume, job, { signal }, existing),
    );
    if (!drafts) return;
    const before = useResumeStore.getState().interview;
    updateInterview((d) => void d.questions.push(...drafts.map((q) => newQuestion(q))));
    showToast('success', `${drafts.length} more question${drafts.length === 1 ? '' : 's'} added.`, { label: 'Undo', run: restore(before) });
  };

  return (
    <Card
      title="Get ready for the interview"
      icon={<MessageCircle className="text-stone-900" />}
      sub="Likely questions for this job, from your resume and the job posting. Add talking points, then practice your answers."
    >
      <div>
        <label htmlFor="interview-job" className="mb-1 block text-sm font-medium text-stone-700">Job posting</label>
        <textarea
          id="interview-job"
          rows={has ? 3 : 5}
          value={job}
          onChange={(e) => setJob(e.target.value)}
          placeholder="Paste the full job description: title, company, responsibilities and requirements."
          aria-describedby="interview-job-help"
          className={`${softInput} resize-y leading-relaxed`}
        />
        <p id="interview-job-help" className="mt-1 text-sm text-stone-500">
          Saved with this resume. {job.trim() ? 'Tailor and the cover letter use it too.' : 'Without one, the questions fit the kind of role your resume points to.'}
        </p>
      </div>
      {jobChanged ? (
        <p className={`${ALERT} bg-amber-50 text-amber-900`}>
          <AlertTriangle className="mt-0.5 shrink-0 text-amber-600" />
          The job posting has changed since this list was made. Make a new list for the new job, or keep this one.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <button type="button" onClick={() => void makeList()} disabled={resumeEmpty} className={has && !jobChanged ? btnSecondary : btnPrimary}>
          <Sparkles /> {has ? 'Make a new list' : 'Make my question list'}
        </button>
        {has ? (
          <button type="button" onClick={() => void addMore()} disabled={resumeEmpty} className={jobChanged ? btnSecondary : btnPrimary}>
            <Plus /> Add more questions
          </button>
        ) : null}
        <span className="text-sm text-stone-500">
          {resumeEmpty
            ? 'Fill in your resume first: the questions come from it.'
            : shortJob
              ? 'That job posting looks short. Paste all of it for better questions.'
              : null}
        </span>
      </div>
      <p className="text-sm text-stone-500">Sends your resume (without contact details) and the job posting to your AI provider.</p>
      {ai.error ? (
        <p role="alert" className={`${ALERT} bg-red-50 text-red-800`}><AlertCircle className="mt-0.5 shrink-0" /> {ai.error}</p>
      ) : null}
    </Card>
  );
}

function GroupCard({ group }: { group: QuestionGroup }) {
  const meta = GROUPS.find((g) => g.id === group)!;
  const questions = useResumeStore((s) => s.interview.questions);
  const items = questions.filter((q) => q.group === group);
  return (
    <Card title={meta.title} sub={meta.sub} action={<span className="mt-0.5 shrink-0 rounded-full bg-stone-100 px-2 py-0.5 text-sm font-semibold text-stone-600 tabular-nums">{items.length}</span>}>
      {items.length ? (
        <ul className="divide-y divide-stone-100 rounded-2xl border border-stone-200/70">
          {items.map((q) => <QuestionItem key={q.id} q={q} />)}
        </ul>
      ) : null}
      <AddQuestion group={group} />
    </Card>
  );
}

function QuestionItem({ q }: { q: InterviewQuestion }) {
  const [open, setOpen] = useState(false);
  const updateInterview = useResumeStore((s) => s.updateInterview);
  const openPractice = useUiStore((s) => s.openPractice);
  const showToast = useUiStore((s) => s.showToast);
  const ai = useAiCall();
  const notesPath = `interview.${q.id}.notes`;
  const edit = (fn: (x: InterviewQuestion) => void) =>
    updateInterview((d) => {
      const x = d.questions.find((y) => y.id === q.id);
      if (x) fn(x);
    });

  const draft = async () => {
    const { resume, job } = useResumeStore.getState();
    const before = q.notes;
    const points = await ai.call(
      { title: before.trim() ? 'Improving your talking points' : 'Drafting your talking points', steps: ['Finding the right story in your resume…', 'Writing talking points…'] },
      (cfg, signal) => draftTalkingPoints(cfg, resume, job, q, { signal }, before),
    );
    if (!points) return;
    const notes = points.join('\n');
    edit((x) => void (x.notes = notes));
    showToast(
      'success',
      hasPlaceholders(notes) ? 'Talking points ready. Numbers in “quotes” are guesses: change them to your real figures.' : 'Talking points ready. Make them sound like you.',
      { label: 'Undo', run: () => edit((x) => void (x.notes = before)) },
    );
  };

  const remove = () => {
    const { interview } = useResumeStore.getState();
    const index = interview.questions.findIndex((x) => x.id === q.id);
    if (index < 0) return;
    const removed = interview.questions[index];
    updateInterview((d) => void d.questions.splice(index, 1));
    showToast('success', 'Question removed.', {
      label: 'Undo',
      run: () => updateInterview((d) => void d.questions.splice(Math.min(index, d.questions.length), 0, removed)),
    });
  };

  const status = [q.notes.trim() ? 'notes' : '', q.practice?.answer.trim() ? 'practiced' : ''].filter(Boolean);

  return (
    <li>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-stone-900">{q.question}</span>
          {status.length ? (
            <span className="mt-1 flex gap-1.5">
              {status.map((st) => (
                <span key={st} className="rounded-full bg-sage-50 px-2 py-0.5 text-[13px] font-medium text-sage-800">{st === 'notes' ? 'Has notes' : 'Practiced'}</span>
              ))}
            </span>
          ) : null}
        </span>
        <ChevronDown className={`mt-0.5 shrink-0 text-stone-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open ? (
        <div className="space-y-3 px-4 pb-4">
          {q.why ? <p className="text-[13px] leading-relaxed text-stone-500">{q.why}</p> : null}
          <TextArea
            label={q.group === 'ask' ? 'Your notes' : 'Your talking points'}
            path={notesPath}
            value={q.notes}
            onChange={(v) => edit((x) => void (x.notes = v))}
            minRows={3}
            hint="one per line"
            placeholder={
              q.group === 'experience'
                ? 'Situation: …\nWhat I did: …\nResult: …'
                : q.group === 'ask'
                  ? 'Why you want to know, or a follow-up to ask'
                  : 'Short points to glance at, not a script'
            }
          />
          <div className="flex flex-wrap items-center gap-2">
            {q.group !== 'ask' ? (
              <button type="button" onClick={() => void draft()} className={btnSmSecondary}>
                <Sparkles /> {q.notes.trim() ? 'Improve with AI' : 'Draft with AI'}
              </button>
            ) : null}
            {canPractice(q) ? (
              <button
                type="button"
                onClick={() => {
                  openPractice(q.id);
                  if (!window.matchMedia('(min-width: 1024px)').matches) window.scrollTo({ top: 0 });
                }}
                className={btnSmPrimary}
              >
                <MessageCircle /> Practice
              </button>
            ) : null}
            <button
              type="button"
              onClick={remove}
              aria-label={`Remove question: ${q.question}`}
              className={`${btnIcon} ml-auto`}
            >
              <Trash />
            </button>
          </div>
          {ai.error ? (
            <p role="alert" className={`${ALERT} bg-red-50 text-red-800`}><AlertCircle className="mt-0.5 shrink-0" /> {ai.error}</p>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function AddQuestion({ group }: { group: QuestionGroup }) {
  const [text, setText] = useState('');
  const updateInterview = useResumeStore((s) => s.updateInterview);
  const id = `interview-add-${group}`;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const question = text.trim();
    if (!question) return;
    updateInterview((d) => void d.questions.push(newQuestion({ group, question })));
    setText('');
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <label htmlFor={id} className="sr-only">Add your own question to {GROUPS.find((g) => g.id === group)!.title}</label>
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={group === 'ask' ? 'Add a question you want to ask' : 'Add your own question'}
        className={softInput}
      />
      <button type="submit" disabled={!text.trim()} className={`${btnSmSecondary} shrink-0`}>
        <Plus /> Add
      </button>
    </form>
  );
}
