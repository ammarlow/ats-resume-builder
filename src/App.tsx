import { useEffect, useState } from 'react';
import { isResumeEmpty } from './model/factories';
import { useResumeStore, useUiStore, type MobileTab } from './state/store';
import { importFromFile } from './ui/actions';
import { ChecklistPanel } from './ui/ChecklistPanel';
import { DocBar } from './ui/DocBar';
import { EditorPane } from './ui/EditorPane';
import { AiOverlay } from './ui/ai/AiOverlay';
import { AiSettingsDialog } from './ui/ai/AiSettingsDialog';
import { AiSuggestDialog } from './ui/ai/AiSuggestDialog';
import { ReviewPanel } from './ui/ai/ReviewPanel';
import { TailorPanel } from './ui/ai/TailorPanel';
import { AlertCircle, Award, Check, Eye, ListChecks, MessageCircle, Pencil, Target, Upload, X } from './ui/Icons';
import { ImportReview } from './ui/ImportReview';
import { InterviewPane } from './ui/interview/InterviewPane';
import { PracticePanel } from './ui/interview/PracticePanel';
import { CoverLetterPane } from './ui/letter/CoverLetterPane';
import { LetterPreview, PreviewPane } from './ui/PreviewPane';
import { ReadinessRing, useReadiness } from './ui/Readiness';
import { TemplatePicker, Toolbar } from './ui/Toolbar';
import { useDocMode } from './ui/useDocMode';
import { Welcome } from './ui/Welcome';

function useIsDesktop() {
  const query = '(min-width: 1024px)';
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return match;
}

export default function App() {
  const resume = useResumeStore((s) => s.resume);
  const started = useUiStore((s) => s.started);
  const docCount = useResumeStore((s) => s.docs.length);
  // The welcome screen is for a first visit. With other resumes saved, an empty one opens in the editor.
  const showWelcome = !started && isResumeEmpty(resume) && docCount === 1;
  const dragging = useFileDrop();

  return (
    <div className="min-h-dvh text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:shadow-soft">
        Skip to content
      </a>
      <Toolbar minimal={showWelcome} />
      <div id="main">{showWelcome ? <Welcome /> : <Workspace />}</div>
      <ImportReview />
      <AiSettingsDialog />
      <AiSuggestDialog />
      <AiOverlay />
      <Toast />
      {dragging ? (
        <div className="pointer-events-none fixed inset-0 z-40 grid place-items-center bg-stone-900/20 backdrop-blur-sm">
          <div className="rounded-[24px] border-2 border-dashed border-stone-400 bg-card px-10 py-8 text-center shadow-soft-lg">
            <Upload className="mx-auto text-3xl text-stone-900" />
            <p className="mt-2 font-semibold text-stone-900">Drop your resume or LinkedIn PDF here</p>
            <p className="text-sm text-stone-500">PDF, Word (.docx) or text</p>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Workspace() {
  const isDesktop = useIsDesktop();
  const mobileTab = useUiStore((s) => s.mobileTab);
  const rightTab = useUiStore((s) => s.rightTab);
  const setRightTab = useUiStore((s) => s.setRightTab);
  const docMode = useDocMode();
  const letterMode = docMode === 'letter';
  const interviewMode = docMode === 'interview';
  const resumeMode = docMode === 'resume';
  const readiness = useReadiness();
  const tab = isDesktop ? rightTab : mobileTab;
  const showResumePreview = resumeMode && tab === 'preview';
  const showLetterPreview = letterMode && (isDesktop || tab === 'preview');
  const showPractice = interviewMode && (isDesktop || mobileTab === 'practice');

  return (
    <>
      <main className="mx-auto grid max-w-[1600px] grid-cols-1 gap-6 px-3 py-4 sm:px-4 lg:grid-cols-[minmax(0,1fr)_minmax(420px,0.95fr)]">
        <div className={!isDesktop && mobileTab !== 'edit' ? 'hidden' : ''}>
          <DocBar />
          {letterMode ? <CoverLetterPane /> : interviewMode ? <InterviewPane /> : <EditorPane />}
        </div>
        <aside
          aria-label={letterMode ? 'Cover letter preview' : interviewMode ? 'Practice' : 'Preview, checks, review and tailoring'}
          className={`flex flex-col lg:sticky lg:top-[4.5rem] lg:h-[calc(100dvh-5.5rem)] ${!isDesktop && mobileTab === 'edit' ? 'hidden' : ''} ${!isDesktop ? 'min-h-[calc(100dvh-9rem)]' : ''}`}
        >
          {interviewMode ? (
            isDesktop ? (
              <div className="mb-3 flex min-h-10 items-center px-1">
                <p className="text-sm font-semibold text-stone-800">Practice</p>
              </div>
            ) : null
          ) : letterMode ? (
            isDesktop ? (
              <div className="mb-3 flex min-h-10 flex-wrap items-center justify-between gap-2">
                <p className="px-1 text-sm font-semibold text-stone-800">Cover letter preview</p>
                <div className="xl:hidden"><TemplatePicker /></div>
              </div>
            ) : tab === 'preview' ? (
              <div className="mb-3 flex justify-center"><TemplatePicker /></div>
            ) : null
          ) : isDesktop ? (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div role="tablist" aria-label="Right panel" className="inline-flex rounded-full bg-white/60 p-1 ring-1 ring-stone-900/5 backdrop-blur">
                {(['preview', 'check', 'review', 'tailor'] as const).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    type="button"
                    aria-selected={rightTab === t}
                    onClick={() => setRightTab(t)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition-colors ${rightTab === t ? 'bg-primary text-white shadow-soft' : 'text-stone-600 hover:bg-white/80 hover:text-stone-900'}`}
                  >
                    {t === 'preview' ? 'Preview' : t === 'check' ? 'ATS check' : t === 'review' ? 'AI review' : 'Tailor to job'}
                    {t === 'check' ? <ReadinessBadge pct={readiness.pct} passed={readiness.passed} total={readiness.total} onDark={rightTab === t} /> : null}
                  </button>
                ))}
              </div>
              <div className="xl:hidden"><TemplatePicker /></div>
            </div>
          ) : tab === 'preview' ? (
            <div className="mb-3 flex justify-center"><TemplatePicker /></div>
          ) : null}
          {/* The preview stays mounted (hidden) so the page count is always current for the checklist. */}
          <div className={`min-h-0 flex-1 flex-col ${showResumePreview ? 'flex' : 'hidden'}`}>
            <PreviewPane />
          </div>
          {showLetterPreview ? (
            <div className="flex min-h-0 flex-1 flex-col">
              <LetterPreview />
            </div>
          ) : null}
          {showPractice ? <PracticePanel /> : null}
          {resumeMode && tab === 'check' ? <ChecklistPanel /> : null}
          {resumeMode && tab === 'review' ? <ReviewPanel /> : null}
          {resumeMode && tab === 'tailor' ? <TailorPanel /> : null}
        </aside>
      </main>
      {!isDesktop ? <MobileTabs pct={readiness.pct} passed={readiness.passed} total={readiness.total} /> : null}
    </>
  );
}

/** Next to the ATS check tab: a ring and the share of checks passed. `onDark` when the tab is the active (black) one. */
function ReadinessBadge({ pct, passed, total, onDark = false }: { pct: number; passed: number; total: number; onDark?: boolean }) {
  const tone = onDark ? (pct === 100 ? 'text-sage-200' : 'text-white/70') : pct === 100 ? 'text-sage-700' : 'text-stone-500';
  return (
    <span className="ml-0.5 inline-flex items-center gap-1" title={`${passed} of ${total} checks passed`}>
      <ReadinessRing pct={pct} onDark={onDark} />
      <span className={`text-sm font-semibold tabular-nums ${tone}`}>{pct === 100 ? 'Ready' : `${pct}%`}</span>
      <span className="sr-only">, {passed} of {total} checks passed</span>
    </span>
  );
}

function MobileTabs({ pct, passed, total }: { pct: number; passed: number; total: number }) {
  const tab = useUiStore((s) => s.mobileTab);
  const setTab = useUiStore((s) => s.setMobileTab);
  const docMode = useDocMode();
  const all: { id: MobileTab; label: string; icon: typeof Eye }[] = [
    { id: 'edit', label: 'Edit', icon: Pencil },
    { id: 'preview', label: 'Preview', icon: Eye },
    { id: 'check', label: 'ATS check', icon: Check },
    { id: 'review', label: 'Review', icon: Award },
    { id: 'tailor', label: 'Tailor', icon: Target },
  ];
  // The cover letter has only Edit and Preview; interview prep has Questions and Practice.
  const items =
    docMode === 'letter'
      ? all.slice(0, 2)
      : docMode === 'interview'
        ? [{ id: 'edit' as const, label: 'Questions', icon: ListChecks }, { id: 'practice' as const, label: 'Practice', icon: MessageCircle }]
        : all;
  const two = items.length === 2;
  return (
    <nav aria-label="View" className="fixed inset-x-0 bottom-0 z-20 border-t border-stone-200 bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <div className={`mx-auto grid ${two ? 'max-w-56 grid-cols-2' : 'max-w-md grid-cols-5'}`}>
        {items.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              window.scrollTo({ top: 0 });
            }}
            aria-current={tab === id ? 'page' : undefined}
            className={`relative flex flex-col items-center gap-0.5 py-2 text-sm font-medium ${tab === id ? 'text-stone-950' : 'text-stone-500'}`}
          >
            <span className={`grid h-7 w-12 place-items-center rounded-full transition-colors ${tab === id ? 'bg-primary text-white' : ''}`}>
              <Icon className="text-xl" />
            </span>
            {label}
            {id === 'check' ? (
              <span
                className={`absolute top-1 left-[calc(50%+6px)] rounded-full px-1.5 text-[12px] leading-4 font-bold tabular-nums ${pct === 100 ? 'bg-sage-100 text-sage-800' : 'bg-white text-stone-800 ring-1 ring-stone-200'}`}
              >
                {pct === 100 ? 'Ready' : `${pct}%`}
                <span className="sr-only">, {passed} of {total} checks passed</span>
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </nav>
  );
}

function Toast() {
  const toast = useUiStore((s) => s.toast);
  const clear = useUiStore((s) => s.clearToast);
  useEffect(() => {
    if (!toast) return;
    // Longer when there is something to click, such as Undo.
    const t = window.setTimeout(clear, toast.tone === 'error' || toast.action ? 9000 : 5000);
    return () => window.clearTimeout(t);
  }, [toast, clear]);
  if (!toast) return null;
  const Icon = toast.tone === 'error' ? AlertCircle : Check;
  return (
    <div className="fixed inset-x-0 bottom-20 z-50 flex justify-center px-4 lg:bottom-6" role={toast.tone === 'error' ? 'alert' : 'status'}>
      <div className={`flex max-w-lg items-start gap-3 rounded-2xl px-4 py-3 text-sm shadow-soft-lg ${toast.tone === 'error' ? 'bg-red-700 text-white' : 'bg-primary text-white'}`}>
        <Icon className="mt-0.5 shrink-0 text-base" />
        <p className="flex-1">{toast.text}</p>
        {toast.action ? (
          <button
            type="button"
            onClick={() => {
              toast.action?.run();
              clear();
            }}
            className="-my-1 shrink-0 rounded-full bg-white/15 px-3 py-1 font-semibold text-white transition-colors hover:bg-white/25"
          >
            {toast.action.label}
          </button>
        ) : null}
        <button type="button" aria-label="Dismiss" onClick={clear} className="rounded-full p-0.5 opacity-80 hover:opacity-100">
          <X />
        </button>
      </div>
    </div>
  );
}

/** Drag a file anywhere onto the page to import it. */
function useFileDrop() {
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let depth = 0;
    const hasFile = (e: DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFile(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!hasFile(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const over = (e: DragEvent) => {
      if (hasFile(e)) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      if (!hasFile(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const file = e.dataTransfer?.files?.[0];
      if (file) void importFromFile(file, 'resume');
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);
  return dragging;
}
