import { useEffect, useRef, useState } from 'react';
import { btnGhost, btnPrimary, btnSecondary } from './Modal';
import { readImportWithAi, swapReading } from '../ai/importWithAi';
import { AiError } from '../ai/providers';
import { getAiConfig, useAiReady } from '../ai/store';
import { isResumeEmpty } from '../model/factories';
import { describeResume, mergeResumes, type MergeMode } from '../import/merge';
import { useResumeStore, useUiStore } from '../state/store';
import { beginAiWork } from './ai/aiBusy';
import { READ_STEPS } from './actions';
import { AlertCircle, Check, FileText, Sparkles, UserCard } from './Icons';

/** Shown after a file is read: what we found, and replace / add. */
export function ImportReview() {
  const pending = useUiStore((s) => s.pendingImport);
  const setPending = useUiStore((s) => s.setPendingImport);
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (pending && !d.open) d.showModal();
    if (!pending && d.open) d.close();
  }, [pending]);

  return (
    <dialog
      ref={ref}
      onClose={() => setPending(null)}
      aria-labelledby="import-title"
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-[24px] border border-stone-200/70 bg-card p-0 text-ink shadow-soft-lg backdrop:bg-stone-900/40"
    >
      {pending ? <ReviewBody /> : null}
    </dialog>
  );
}

function ReviewBody() {
  const pending = useUiStore((s) => s.pendingImport)!;
  const ui = useUiStore.getState();
  const current = useResumeStore((s) => s.resume);
  const replace = useResumeStore((s) => s.replace);
  const found = describeResume(pending.resume);
  const currentEmpty = isResumeEmpty(current);
  const flags = Object.keys(pending.resume.importFlags).length;
  const aiReady = useAiReady();
  const [aiError, setAiError] = useState<string | null>(null);
  const byAi = pending.readBy === 'ai';

  const readWithAi = async () => {
    const cfg = getAiConfig();
    if (!cfg) return;
    setAiError(null);
    const work = beginAiWork(`Reading ${pending.fileName}`, READ_STEPS);
    let done = false;
    try {
      ui.setPendingImport(await readImportWithAi(pending, cfg, { signal: work.signal }));
      done = true;
    } catch (e) {
      if (!work.signal.aborted) setAiError(e instanceof AiError ? e.message : 'Something went wrong. Please try again.');
    } finally {
      work.end(done);
    }
  };

  const apply = (mode: MergeMode) => {
    replace(mergeResumes(current, pending.resume, mode));
    ui.setLeftovers(pending.unmatched.length ? { fileName: pending.fileName, lines: pending.unmatched } : null);
    ui.setStarted(true);
    ui.setPendingImport(null);
    ui.showToast(
      'success',
      byAi
        ? 'Imported. Give each section a quick check before you download.'
        : flags ? 'Imported. Fields highlighted in yellow need a quick check.' : 'Imported. Review each section before you download.',
    );
  };

  return (
    <div className="p-6">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-stone-100 text-xl text-stone-900">
          {pending.source === 'linkedin' ? <UserCard /> : <FileText />}
        </span>
        <div className="min-w-0">
          <h2 id="import-title" className="text-lg font-semibold text-stone-900">
            {pending.source === 'linkedin' ? 'LinkedIn profile read' : 'Resume read'}
          </h2>
          <p className="truncate text-sm text-stone-500">{pending.fileName}</p>
        </div>
      </div>

      {byAi ? (
        <div className="mt-4 rounded-xl bg-stone-100/70 px-3 py-2 text-sm text-stone-800">
          <p className="flex gap-2"><Sparkles className="mt-0.5 shrink-0 text-stone-900" /> <span className="min-w-0">Filled in with AI. Give each section a quick check.</span></p>
          {pending.alternative ? (
            <button type="button" onClick={() => ui.setPendingImport(swapReading(pending))} className="mt-1 ml-6 text-sm font-medium text-stone-900 underline">
              Use the built-in reader instead
            </button>
          ) : null}
        </div>
      ) : aiReady && pending.text.trim() ? (
        <div className="mt-4 rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-700">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>Filled in by the built-in reader.</span>
            <button type="button" onClick={() => void (pending.alternative ? ui.setPendingImport(swapReading(pending)) : readWithAi())} className="inline-flex items-center gap-1 font-medium text-stone-900 underline">
              <Sparkles /> {pending.alternative ? 'Use the AI reading instead' : 'Read it with AI instead'}
            </button>
          </p>
          {aiError || pending.aiError ? (
            <p role="alert" className="mt-1 flex gap-1.5 text-red-700"><AlertCircle className="mt-0.5 shrink-0" /> {aiError || pending.aiError}</p>
          ) : null}
        </div>
      ) : null}

      {pending.notices.map((n) => (
        <p key={n} className="mt-4 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">{n}</p>
      ))}

      {found.length ? (
        <>
          <p className="mt-5 text-sm font-medium text-stone-700">We found:</p>
          <ul className="mt-2 flex flex-wrap gap-2">
            {found.map((f) => (
              <li key={f} className="inline-flex items-center gap-1 rounded-full bg-sage-50 px-2.5 py-1 text-sm text-sage-900">
                <Check className="text-sage-600" /> {f}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-5 text-sm text-stone-700">
          We couldn't recognize much in this file. You can still use it and fill in the rest by hand.
        </p>
      )}

      <p className="mt-4 text-sm leading-relaxed text-stone-600">
        {flags ? `${flags} field${flags === 1 ? '' : 's'} we weren't sure about will be highlighted in yellow. ` : ''}
        {pending.unmatched.length
          ? `${pending.unmatched.length} line${pending.unmatched.length === 1 ? '' : 's'} didn't fit any field; you'll find ${pending.unmatched.length === 1 ? 'it' : 'them'} above the editor to copy from.`
          : ''}
      </p>

      <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" onClick={() => ui.setPendingImport(null)} className={btnGhost}>
          Cancel
        </button>
        {currentEmpty ? (
          <button type="button" autoFocus onClick={() => apply('replace')} className={btnPrimary}>
            Continue
          </button>
        ) : (
          <>
            <button type="button" onClick={() => apply('add')} className={btnSecondary}>
              Add to my resume
            </button>
            <button type="button" autoFocus onClick={() => apply('replace')} className={btnPrimary}>
              Replace my resume
            </button>
          </>
        )}
      </div>
    </div>
  );
}
