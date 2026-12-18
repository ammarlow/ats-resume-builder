import type { ReactNode } from 'react';
import { useAiReady, useAiStore } from '../ai/store';
import { useUiStore } from '../state/store';
import { chooseAndImport, restoreBackup } from './actions';
import { Check, FileText, Pencil, Shield, Sparkles, UserCard } from './Icons';

function AiNote() {
  const ready = useAiReady();
  const useForImport = useAiStore((s) => s.useForImport);
  const openAiDialog = useUiStore((s) => s.openAiDialog);
  return (
    <p className="mt-6 flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-center text-sm text-stone-600">
      <Sparkles className="text-stone-900" />
      {ready ? (
        <>
          <span>AI is on{useForImport ? ' and will read the file you import.' : '.'}</span>
          <button type="button" onClick={() => openAiDialog({ kind: 'settings' })} className="font-medium text-stone-900 underline">AI settings</button>
        </>
      ) : (
        <>
          <span>Optional:</span>
          <button type="button" onClick={() => openAiDialog({ kind: 'settings' })} className="font-medium text-stone-900 underline">add your own AI key</button>
          <span>(Claude, OpenAI, Gemini or OpenRouter) to read files with AI and polish your writing.</span>
        </>
      )}
    </p>
  );
}

function Option({ icon, title, children, action, onClick, primary }: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action: string;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <div className="flex flex-col rounded-[20px] border border-stone-200/60 bg-card p-6 shadow-soft">
      <span className="mb-4 grid size-11 place-items-center rounded-2xl bg-stone-100 text-2xl text-stone-900">{icon}</span>
      <h2 className="text-lg font-bold tracking-tight text-stone-900">{title}</h2>
      <div className="mt-2 flex-1 text-sm leading-relaxed text-stone-600">{children}</div>
      <button
        type="button"
        onClick={onClick}
        className={`mt-5 inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-semibold transition-colors ${
          primary ? 'bg-primary text-white shadow-soft hover:bg-primary-hover' : 'border border-stone-300 bg-card text-stone-800 hover:border-stone-400 hover:bg-stone-50'
        }`}
      >
        {action}
      </button>
    </div>
  );
}

export function Welcome() {
  const setStarted = useUiStore((s) => s.setStarted);
  const busy = useUiStore((s) => s.busy);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:py-14">
      <div className="mx-auto max-w-2xl text-center">
        <h1 className="text-3xl font-bold tracking-tight text-balance text-stone-900 sm:text-4xl">Let’s make a resume you’re proud to send</h1>
        <p className="mt-3 text-base text-pretty text-stone-600 sm:text-lg">
          Start from your LinkedIn profile or an existing resume, polish it with friendly checks, and download a clean PDF
          that applicant tracking systems can read. No account needed, and nothing leaves your device unless you turn on
          the optional AI assistant.
        </p>
      </div>

      {busy ? (
        <p className="mt-8 text-center text-sm font-medium text-stone-700" aria-live="polite">Reading your file…</p>
      ) : null}

      <div className="mt-10 grid gap-4 md:grid-cols-3">
        <Option icon={<UserCard />} title="Import from LinkedIn" action="Choose LinkedIn PDF" onClick={() => void chooseAndImport('linkedin')} primary>
          <ol className="list-decimal space-y-1 pl-5">
            <li>Open your LinkedIn profile</li>
            <li>Click <strong>More</strong> (or <strong>Resources</strong>) → <strong>Save to PDF</strong></li>
            <li>Choose that PDF here</li>
          </ol>
        </Option>
        <Option icon={<FileText />} title="Import my resume" action="Choose resume file" onClick={() => void chooseAndImport('resume')}>
          <p>Upload your current resume as a <strong>PDF</strong>, <strong>Word (.docx)</strong> or <strong>text</strong> file. You can also drag and drop it anywhere on this page.</p>
        </Option>
        <Option icon={<Pencil />} title="Start from scratch" action="Start with a blank form" onClick={() => setStarted(true)}>
          <p>Fill in a friendly form, one section at a time, and watch your resume take shape as you type.</p>
        </Option>
      </div>
      <AiNote />

      <div className="mt-10 grid gap-6 rounded-[20px] border border-stone-200/60 bg-card p-6 shadow-soft sm:grid-cols-2">
        <div>
          <h2 className="flex items-center gap-2 font-semibold text-stone-900"><Shield className="text-stone-900" /> Made for applicant tracking systems</h2>
          <ul className="mt-3 space-y-2 text-sm text-stone-600">
            {['Single-column layouts with standard fonts', 'Standard section headings that ATS recognize', 'Real, selectable text: no images, tables or icons', 'Built-in checklist that flags common problems'].map((t) => (
              <li key={t} className="flex gap-2"><Check className="mt-0.5 shrink-0 text-stone-900" /> {t}</li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="font-semibold text-stone-900">Private and simple</h2>
          <ul className="mt-3 space-y-2 text-sm text-stone-600">
            {['Works in your browser, with no app server or account', 'Saves automatically on this device', 'AI is optional: use your own key, or skip it', 'Back up or move your data with a .json file'].map((t) => (
              <li key={t} className="flex gap-2"><Check className="mt-0.5 shrink-0 text-stone-900" /> {t}</li>
            ))}
          </ul>
          <button type="button" onClick={() => void restoreBackup()} className="mt-4 text-sm font-medium text-stone-900 underline underline-offset-2 hover:text-stone-600">
            Have a backup file? Restore it
          </button>
        </div>
      </div>
    </main>
  );
}
