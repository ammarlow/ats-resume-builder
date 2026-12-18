import { useEffect, useRef, useState } from 'react';
import { useAiReady } from '../ai/store';
import { useDocMode } from './useDocMode';
import { useResumeStore, useUiStore, type DocMode, type SavedResume } from '../state/store';
import { createResume, deleteResume, switchResume } from './actions';
import { softInput } from './fields/Fields';
import { Check, ChevronDown, Copy, Files, Pencil, Plus, Trash } from './Icons';
import { btnGhost, btnPrimary, Modal, ModalHeader } from './Modal';
import { MenuItem, Popover, Segmented } from './Toolbar';

/**
 * Above the editor: which resume is open, and whether you're editing the resume,
 * its cover letter, or (when AI is set up) preparing for the interview.
 */
export function DocBar() {
  const mode = useDocMode();
  const setMode = useUiStore((s) => s.setDocMode);
  const aiReady = useAiReady();
  const options: { value: DocMode; label: string }[] = [{ value: 'resume', label: 'Resume' }, { value: 'letter', label: 'Cover letter' }];
  if (aiReady) options.push({ value: 'interview', label: 'Interview prep' });
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <ResumeSwitcher />
      <Segmented<DocMode>
        label="Document"
        value={mode}
        options={options}
        onChange={(m) => {
          setMode(m);
          window.scrollTo({ top: 0 });
        }}
      />
    </div>
  );
}

type NameMode = 'copy' | 'blank' | 'rename';

function ResumeSwitcher() {
  const docs = useResumeStore((s) => s.docs);
  const activeId = useResumeStore((s) => s.activeId);
  const active = docs.find((d) => d.id === activeId);
  const aiReady = useAiReady();
  const [naming, setNaming] = useState<NameMode | null>(null);
  const name = active?.name ?? '';

  return (
    <>
      <Popover
        label={`Resume: ${name}. Switch, copy or rename`}
        align="left"
        className="max-w-[min(18rem,calc(100vw-1.5rem))] bg-white/60 text-stone-900 ring-1 ring-stone-900/5 backdrop-blur"
        button={
          <>
            <Files className="shrink-0 text-base text-stone-500" />
            <span className="truncate font-semibold">{name}</span>
            <ChevronDown className="shrink-0 text-sm text-stone-500" />
          </>
        }
      >
        {(close) => (
          <div className="w-80 max-w-full">
            <p className="px-3 pt-1.5 pb-1 text-sm font-semibold tracking-wide text-stone-500 uppercase">Your resumes</p>
            <ul className="max-h-72 overflow-auto">
              {docs.map((d) => (
                <li key={d.id}>
                  <button
                    type="button"
                    aria-current={d.id === activeId ? 'true' : undefined}
                    onClick={() => {
                      close();
                      switchResume(d.id);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors hover:bg-stone-100 ${d.id === activeId ? 'bg-stone-100/70' : ''}`}
                  >
                    <span className="grid size-5 shrink-0 place-items-center text-stone-900">{d.id === activeId ? <Check /> : null}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-stone-900">{d.name}</span>
                      <span className="block truncate text-sm text-stone-500">{describe(d, aiReady)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="my-1 border-t border-stone-100" />
            <MenuItem icon={<Copy />} title="Copy for another job" sub="Same resume, with its own job posting and cover letter" onClick={() => { close(); setNaming('copy'); }} />
            <MenuItem icon={<Plus />} title="New blank resume" onClick={() => { close(); setNaming('blank'); }} />
            <div className="my-1 border-t border-stone-100" />
            <MenuItem icon={<Pencil />} title="Rename" onClick={() => { close(); setNaming('rename'); }} />
            {docs.length > 1 ? (
              <MenuItem icon={<Trash />} title="Delete this resume" sub="With its cover letter. You can undo it." onClick={() => { close(); deleteResume(activeId); }} />
            ) : null}
          </div>
        )}
      </Popover>
      <NameDialog mode={naming} current={name} onClose={() => setNaming(null)} />
    </>
  );
}

/** "Edited today · cover letter · job posting · interview prep" */
function describe(d: SavedResume, aiReady: boolean): string {
  const parts = [`Edited ${relativeDay(d.updatedAt)}`];
  if (d.letter.body.trim()) parts.push('cover letter');
  if (d.job.trim()) parts.push('job posting');
  // Interview prep needs AI, so it's only mentioned when AI is set up.
  if (aiReady && d.interview.questions.length) parts.push('interview prep');
  return parts.join(' · ');
}

export function relativeDay(time: number, now = Date.now()): string {
  const day = (t: number) => {
    const d = new Date(t);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  };
  const days = Math.round((day(now) - day(time)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return `${days} days ago`;
  return `on ${new Date(time).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`;
}

const NAME_TEXT: Record<NameMode, { title: string; button: string; sub: string }> = {
  copy: { title: 'Copy for another job', button: 'Make a copy', sub: 'Everything in this resume is copied. The copy gets its own job posting and cover letter.' },
  blank: { title: 'New blank resume', button: 'Create', sub: 'Start from an empty resume. Your other resumes stay as they are.' },
  rename: { title: 'Rename this resume', button: 'Rename', sub: 'Only you see this name. It isn’t on the PDF.' },
};

function NameDialog({ mode, current, onClose }: { mode: NameMode | null; current: string; onClose: () => void }) {
  return (
    <Modal open={!!mode} onClose={onClose} labelledBy="name-dialog-title">
      {mode ? <NameForm key={mode} mode={mode} current={current} onClose={onClose} /> : null}
    </Modal>
  );
}

function NameForm({ mode, current, onClose }: { mode: NameMode; current: string; onClose: () => void }) {
  const activeId = useResumeStore((s) => s.activeId);
  const rename = useResumeStore((s) => s.rename);
  const [value, setValue] = useState(() => (mode === 'rename' ? current : mode === 'copy' ? `${current} (copy)` : ''));
  const inputRef = useRef<HTMLInputElement>(null);

  // Select the suggested name once the dialog is open, so typing replaces it.
  useEffect(() => {
    const id = requestAnimationFrame(() => inputRef.current?.select());
    return () => cancelAnimationFrame(id);
  }, []);

  const text = NAME_TEXT[mode];
  return (
    <form
      className="p-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (mode === 'rename') rename(activeId, value);
        else createResume(value, mode);
        onClose();
      }}
    >
      <ModalHeader id="name-dialog-title" icon={mode === 'rename' ? <Pencil /> : mode === 'copy' ? <Copy /> : <Plus />} title={text.title} sub={text.sub} />
      <label htmlFor="resume-name" className="mt-5 mb-1 block text-sm font-medium text-stone-800">Name</label>
      <input
        id="resume-name"
        ref={inputRef}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="e.g. Product Manager – Fintech"
        aria-describedby="resume-name-help"
        maxLength={80}
        className={softInput}
      />
      <p id="resume-name-help" className="mt-1 text-sm text-stone-500">
        Name it after the job or company, so it’s easy to find later.
      </p>
      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} className={btnGhost}>Cancel</button>
        <button type="submit" className={btnPrimary}>{text.button}</button>
      </div>
    </form>
  );
}
