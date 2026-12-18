import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { DateFormat, FontScale, Margins, PaperSize, TemplateId } from '../model/resume';
import { TEMPLATE_LIST } from '../pdf/templates';
import { useResumeStore, useUiStore } from '../state/store';
import { chooseAndImport, downloadPdf, restoreBackup, saveBackup, startOver } from './actions';
import { useAiReady } from '../ai/store';
import { startReview } from './ai/review';
import { Award, ChevronDown, Download, FileText, Key, Mail, MessageCircle, More, Pencil, Sliders, Sparkles, Target, Upload, UserCard } from './Icons';

export function Popover({ label, button, children, align = 'right', className = '' }: {
  label: string;
  button: ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Keep the open menu inside the screen: slide it sideways if it would stick out.
  // Menus open leftwards from the button by default (align right): overflow on the
  // left never makes the page scroll sideways, unlike overflow on the right.
  useLayoutEffect(() => {
    const el = panelRef.current;
    if (!open || !el) return;
    const fit = () => {
      el.style.transform = '';
      const r = el.getBoundingClientRect();
      const margin = 8;
      const vw = document.documentElement.clientWidth;
      let dx = 0;
      if (r.right > vw - margin) dx = vw - margin - r.right;
      if (r.left + dx < margin) dx = margin - r.left;
      el.style.transform = dx ? `translateX(${Math.round(dx)}px)` : '';
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-200/60 hover:text-stone-900 ${open ? 'bg-stone-200/60 text-stone-900' : ''} ${className}`}
      >
        {button}
      </button>
      {open ? (
        <div
          ref={panelRef}
          className={`absolute top-11 z-30 w-max max-w-[calc(100vw-1rem)] min-w-64 rounded-2xl border border-stone-200/70 bg-card p-1.5 shadow-soft-lg ${align === 'right' ? 'right-0' : 'left-0'}`}
        >
          {children(() => setOpen(false))}
        </div>
      ) : null}
    </div>
  );
}

export function MenuItem({ icon, title, sub, onClick }: { icon?: ReactNode; title: string; sub?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-stone-100">
      {icon ? <span className="mt-0.5 text-lg text-stone-500">{icon}</span> : null}
      <span>
        <span className="block text-sm font-medium text-stone-900">{title}</span>
        {sub ? <span className="block text-sm text-stone-500">{sub}</span> : null}
      </span>
    </button>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-full bg-white/60 p-1 ring-1 ring-stone-900/5 backdrop-blur">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 py-1 text-sm font-medium transition-colors ${
            value === o.value ? 'bg-primary text-white shadow-soft' : 'text-stone-600 hover:bg-white/80 hover:text-stone-900'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SettingRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 px-3 py-2">
      <span className="text-sm text-stone-700">{label}</span>
      {children}
    </div>
  );
}

export function TemplatePicker() {
  const templateId = useResumeStore((s) => s.resume.templateId);
  const update = useResumeStore((s) => s.update);
  return (
    <Segmented<TemplateId>
      label="Template"
      value={templateId}
      options={TEMPLATE_LIST.map((t) => ({ value: t.id, label: t.name }))}
      onChange={(v) => update((d) => void (d.templateId = v))}
    />
  );
}

function DesignMenu() {
  const settings = useResumeStore((s) => s.resume.settings);
  const templateId = useResumeStore((s) => s.resume.templateId);
  const update = useResumeStore((s) => s.update);
  return (
    <Popover label="Design and layout" button={<><Sliders className="text-base" /><span className="hidden sm:inline">Design</span></>}>
      {() => (
        <div className="w-80 max-w-[85vw] py-1">
          <p className="px-3 pt-1 pb-2 text-sm font-semibold tracking-wide text-stone-500 uppercase">Template</p>
          <div className="space-y-1 px-1.5">
            {TEMPLATE_LIST.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => update((d) => void (d.templateId = t.id))}
                className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left transition-colors ${
                  templateId === t.id ? 'border-primary bg-stone-50 ring-1 ring-primary' : 'border-stone-200 hover:bg-stone-50'
                }`}
              >
                <span>
                  <span className="block text-sm font-medium text-stone-900" style={{ fontFamily: t.font === 'Times-Roman' ? 'Times New Roman, serif' : 'Helvetica, Arial, sans-serif' }}>{t.name}</span>
                  <span className="block text-sm text-stone-500">{t.description}</span>
                </span>
                {templateId === t.id ? <span className="text-sm font-semibold text-stone-900">Selected</span> : null}
              </button>
            ))}
          </div>
          <div className="my-2 border-t border-stone-100" />
          <SettingRow label="Text size">
            <Segmented<FontScale> label="Text size" value={settings.fontScale} options={[{ value: 'S', label: 'S' }, { value: 'M', label: 'M' }, { value: 'L', label: 'L' }]} onChange={(v) => update((d) => void (d.settings.fontScale = v))} />
          </SettingRow>
          <SettingRow label="Margins">
            <Segmented<Margins> label="Margins" value={settings.margins} options={[{ value: 'normal', label: 'Normal' }, { value: 'narrow', label: 'Narrow' }]} onChange={(v) => update((d) => void (d.settings.margins = v))} />
          </SettingRow>
          <SettingRow label="Paper">
            <Segmented<PaperSize> label="Paper size" value={settings.paperSize} options={[{ value: 'LETTER', label: 'Letter' }, { value: 'A4', label: 'A4' }]} onChange={(v) => update((d) => void (d.settings.paperSize = v))} />
          </SettingRow>
          <SettingRow label="Dates">
            <Segmented<DateFormat> label="Date format" value={settings.dateFormat} options={[{ value: 'Mon YYYY', label: 'Jan 2024' }, { value: 'MM/YYYY', label: '01/2024' }]} onChange={(v) => update((d) => void (d.settings.dateFormat = v))} />
          </SettingRow>
        </div>
      )}
    </Popover>
  );
}

function AiMenu({ minimal }: { minimal: boolean }) {
  const ready = useAiReady();
  const openAiDialog = useUiStore((s) => s.openAiDialog);
  const showTailor = useUiStore((s) => s.showTailor);
  const setDocMode = useUiStore((s) => s.setDocMode);
  const setMobileTab = useUiStore((s) => s.setMobileTab);
  if (!ready || minimal) {
    return (
      <button
        type="button"
        onClick={() => openAiDialog({ kind: 'settings' })}
        className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-200/60 hover:text-stone-900"
        aria-label={ready ? 'AI settings' : 'Add AI (optional)'}
      >
        <Sparkles className={`text-base ${ready ? 'text-stone-900' : ''}`} />
        <span className="hidden sm:inline">{ready ? 'AI on' : 'Add AI'}</span>
      </button>
    );
  }
  return (
    <Popover label="AI tools" button={<><Sparkles className="text-base text-stone-900" /><span className="hidden sm:inline">AI</span><ChevronDown className="hidden text-sm sm:inline" /></>}>
      {(close) => (
        <div className="w-72 max-w-full">
          <MenuItem icon={<Award />} title="Review my resume" sub="A score and fixes, next to strong resumes at top companies" onClick={() => { close(); void startReview(); }} />
          <MenuItem icon={<Target />} title="Tailor to a job posting" sub="Keywords, skills and a summary for one job" onClick={() => { close(); showTailor(); }} />
          <MenuItem icon={<Pencil />} title="Write my summary" sub="From your experience and skills" onClick={() => { close(); setDocMode('resume'); openAiDialog({ kind: 'summary' }); }} />
          <MenuItem icon={<Mail />} title="Write a cover letter" sub="For the job posting saved with this resume" onClick={() => { close(); setDocMode('letter'); setMobileTab('edit'); window.scrollTo({ top: 0 }); }} />
          <MenuItem icon={<MessageCircle />} title="Prepare for the interview" sub="Likely questions for this job, and practice" onClick={() => { close(); setDocMode('interview'); setMobileTab('edit'); window.scrollTo({ top: 0 }); }} />
          <div className="my-1 border-t border-stone-100" />
          <MenuItem icon={<Key />} title="AI settings" sub="Provider, API key and model" onClick={() => { close(); openAiDialog({ kind: 'settings' }); }} />
        </div>
      )}
    </Popover>
  );
}

export function Toolbar({ minimal = false }: { minimal?: boolean }) {
  const busy = useUiStore((s) => s.busy);
  const letterMode = useUiStore((s) => s.docMode === 'letter');
  return (
    <header className="sticky top-0 z-20 border-b border-stone-900/5 bg-white/30 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-2 px-3 sm:px-4">
        <div className="mr-auto flex min-w-0 items-center gap-2">
          <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-primary text-white shadow-soft" aria-hidden="true">
            <FileText />
          </span>
          <span className={`truncate font-display text-lg font-bold tracking-tight text-stone-900 ${minimal ? '' : 'max-[420px]:sr-only'}`}>
            Kertas
          </span>
        </div>
        {busy ? <span className="mr-2 hidden text-sm text-stone-500 sm:inline" aria-live="polite">Working…</span> : null}
        {minimal ? <AiMenu minimal /> : null}
        {minimal ? null : (
          <>
            <Popover label="Import" button={<><Upload className="text-base" /><span className="hidden sm:inline">Import</span><ChevronDown className="hidden text-sm sm:inline" /></>}>
              {(close) => (
                <>
                  <MenuItem icon={<UserCard />} title="LinkedIn profile PDF" sub="Profile → More → Save to PDF" onClick={() => { close(); void chooseAndImport('linkedin'); }} />
                  <MenuItem icon={<FileText />} title="Existing resume" sub="PDF, Word (.docx) or text" onClick={() => { close(); void chooseAndImport('resume'); }} />
                </>
              )}
            </Popover>
            <div className="hidden xl:block"><TemplatePicker /></div>
            <DesignMenu />
            <AiMenu minimal={false} />
            <button
              type="button"
              onClick={() => void downloadPdf()}
              disabled={busy}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-white shadow-soft transition-colors hover:bg-primary-hover disabled:opacity-60"
            >
              <Download className="text-base" />
              <span className="hidden sm:inline">{letterMode ? 'Download letter' : 'Download PDF'}</span>
              <span className="sm:hidden">PDF</span>
              {letterMode ? <span className="sr-only sm:hidden"> of your cover letter</span> : null}
            </button>
            <Popover label="More options" button={<More className="text-lg" />}>
              {(close) => (
                <>
                  <MenuItem title="Save a backup" sub="All your resumes and cover letters, as a .json file" onClick={() => { close(); saveBackup(); }} />
                  <MenuItem title="Restore from backup" sub="Adds the resumes in a .json backup" onClick={() => { close(); void restoreBackup(); }} />
                  <div className="my-1 border-t border-stone-100" />
                  <MenuItem title="Start over" sub="Delete all resumes on this device" onClick={() => { close(); startOver(); }} />
                </>
              )}
            </Popover>
          </>
        )}
      </div>
    </header>
  );
}
