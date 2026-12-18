import { useEffect, useState } from 'react';
import { newCustomEntry, newCustomSection } from '../model/factories';
import { customSectionId, isCustomSection, type SectionId } from '../model/resume';
import { useResumeStore, useUiStore } from '../state/store';
import { fieldId } from './fields/Fields';
import { AlertTriangle, Plus, X } from './Icons';
import { ContactSection } from './sections/ContactSection';
import { EducationSection } from './sections/EducationSection';
import { ExperienceSection } from './sections/ExperienceSection';
import {
  CertificationsSection, CustomSectionEditor, LanguagesSection, ProjectsSection, SummarySection,
} from './sections/OtherSections';
import { SkillsSection } from './sections/SkillsSection';

function SectionEditor({ id }: { id: SectionId }) {
  if (isCustomSection(id)) return <CustomSectionEditor sectionId={customSectionId(id)} />;
  switch (id) {
    case 'summary': return <SummarySection />;
    case 'experience': return <ExperienceSection />;
    case 'education': return <EducationSection />;
    case 'skills': return <SkillsSection />;
    case 'projects': return <ProjectsSection />;
    case 'certifications': return <CertificationsSection />;
    case 'languages': return <LanguagesSection />;
  }
}

const CUSTOM_SUGGESTIONS = ['Volunteer Experience', 'Awards', 'Publications', 'Activities', 'Courses', 'Interests'];

export function EditorPane() {
  const order = useResumeStore((s) => s.resume.settings.sectionOrder);
  const update = useResumeStore((s) => s.update);
  const focus = useUiStore((s) => s.focus);
  const requestFocus = useUiStore((s) => s.requestFocus);

  // Jump to a field when the ATS checklist asks for it.
  useEffect(() => {
    if (!focus) return;
    const timer = window.setTimeout(() => {
      const el =
        (focus.path && document.getElementById(fieldId(focus.path))) || document.getElementById(`section-${focus.section}`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
        el.focus({ preventScroll: true });
      }
    }, 60);
    return () => window.clearTimeout(timer);
  }, [focus]);

  const addCustom = (title: string) => {
    const s = newCustomSection({ title, entries: [newCustomEntry()] });
    update((d) => {
      d.custom.push(s);
      d.settings.sectionOrder.push(`custom:${s.id}`);
    });
    requestFocus(`custom:${s.id}`, `custom.${s.id}.title`);
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-8">
      <ImportBanner />
      <ContactSection />
      {order.map((id) => (
        <SectionEditor key={id} id={id} />
      ))}
      <div className="rounded-[20px] border border-dashed border-stone-300 bg-card/50 p-5">
        <p className="mb-3 text-sm font-medium text-stone-700">Have more to share? Add a section</p>
        <div className="flex flex-wrap gap-2">
          {CUSTOM_SUGGESTIONS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => addCustom(t)}
              className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-card px-3 py-1.5 text-sm text-stone-700 shadow-soft transition-colors hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900"
            >
              <Plus className="text-sm" /> {t}
            </button>
          ))}
          <button
            type="button"
            onClick={() => addCustom('')}
            className="inline-flex items-center gap-1 rounded-full border border-stone-200 bg-card px-3 py-1.5 text-sm text-stone-700 shadow-soft transition-colors hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900"
          >
            <Plus className="text-sm" /> Custom…
          </button>
        </div>
      </div>
    </div>
  );
}

function ImportBanner() {
  const leftovers = useUiStore((s) => s.leftovers);
  const setLeftovers = useUiStore((s) => s.setLeftovers);
  const flagCount = useResumeStore((s) => Object.keys(s.resume.importFlags).length);
  const update = useResumeStore((s) => s.update);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  if (!flagCount && !leftovers?.lines.length) return null;

  const copy = async (text: string, i: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(i);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard not available */
    }
  };

  return (
    <div className="rounded-[20px] border border-amber-200 bg-amber-50 p-5 text-sm text-amber-950" role="region" aria-label="Import review">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 shrink-0 text-lg text-amber-600" />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="font-medium">
            {flagCount
              ? `${flagCount} imported field${flagCount === 1 ? '' : 's'} could use a quick look. ${flagCount === 1 ? 'It’s' : 'They’re'} highlighted in yellow, and editing a field marks it as checked.`
              : 'Your import is done. Nice work!'}
          </p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {leftovers?.lines.length ? (
              <button type="button" className="font-medium text-amber-800 underline underline-offset-2" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
                {open ? 'Hide' : 'Show'} {leftovers.lines.length} line{leftovers.lines.length === 1 ? '' : 's'} we couldn't place
              </button>
            ) : null}
            {flagCount ? (
              <button type="button" className="font-medium text-amber-800 underline underline-offset-2" onClick={() => update((d) => void (d.importFlags = {}))}>
                Mark all as checked
              </button>
            ) : null}
          </div>
          {open && leftovers ? (
            <ul className="max-h-64 space-y-1 overflow-auto rounded-xl border border-amber-200 bg-card p-2">
              {leftovers.lines.map((line, i) => (
                <li key={i} className="flex items-start gap-2 rounded-lg px-1 py-0.5 hover:bg-amber-50">
                  <span className="min-w-0 flex-1 break-words text-stone-700">{line}</span>
                  <button type="button" onClick={() => copy(line, i)} className="shrink-0 rounded-full px-2 py-0.5 text-sm font-medium text-stone-900 hover:bg-stone-100">
                    {copied === i ? 'Copied' : 'Copy'}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {leftovers ? (
          <button type="button" aria-label="Dismiss" onClick={() => setLeftovers(null)} className="rounded-full p-1 text-amber-700 hover:bg-amber-100">
            <X />
          </button>
        ) : null}
      </div>
    </div>
  );
}
