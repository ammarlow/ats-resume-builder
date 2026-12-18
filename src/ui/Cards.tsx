import type { ReactNode } from 'react';
import type { SectionId } from '../model/resume';
import { useResumeStore, useUiStore } from '../state/store';
import { ArrowDown, ArrowUp, ChevronDown, Eye, EyeOff, Plus, Trash } from './Icons';

export function moveItem<T>(list: T[], index: number, dir: -1 | 1) {
  const j = index + dir;
  if (j < 0 || j >= list.length) return;
  [list[index], list[j]] = [list[j], list[index]];
}

export function IconButton({ label, onClick, children, disabled, tone = 'default' }: {
  label: string;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
  tone?: 'default' | 'danger';
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex size-8 items-center justify-center rounded-full text-base transition-colors disabled:opacity-30 disabled:hover:bg-transparent ${
        tone === 'danger' ? 'text-stone-500 hover:bg-red-50 hover:text-red-700' : 'text-stone-500 hover:bg-stone-100 hover:text-stone-900'
      }`}
    >
      {children}
    </button>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-stone-300 bg-card/60 px-3 py-2.5 text-sm font-medium text-stone-600 transition-colors hover:border-stone-400 hover:bg-stone-50 hover:text-stone-900"
    >
      <Plus className="text-base" />
      {children}
    </button>
  );
}

interface SectionCardProps {
  id: SectionId | 'contact';
  title: string;
  description?: string;
  count?: number;
  children: ReactNode;
  /** Section reordering and hiding (not for contact). */
  movable?: boolean;
  onDelete?: () => void;
  titleEditor?: ReactNode;
}

export function SectionCard({ id, title, description, count, children, movable = true, onDelete, titleEditor }: SectionCardProps) {
  const collapsed = useUiStore((s) => !!s.collapsed[id]);
  const toggle = useUiStore((s) => s.toggleCollapsed);
  const update = useResumeStore((s) => s.update);
  const order = useResumeStore((s) => s.resume.settings.sectionOrder);
  const hidden = useResumeStore((s) => id !== 'contact' && s.resume.settings.hiddenSections.includes(id));
  const index = id === 'contact' ? -1 : order.indexOf(id);

  return (
    <section id={`section-${id}`} aria-labelledby={`section-title-${id}`} className="scroll-mt-20 rounded-[20px] border border-stone-200/60 bg-card shadow-soft">
      <header className="flex items-center gap-1 px-5 py-3.5">
        <button
          type="button"
          onClick={() => toggle(id)}
          aria-expanded={!collapsed}
          aria-controls={`section-body-${id}`}
          className="group flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          <ChevronDown className={`shrink-0 text-stone-400 transition-transform group-hover:text-stone-700 ${collapsed ? '-rotate-90' : ''}`} />
          <h2 id={`section-title-${id}`} className={`truncate text-[15px] font-bold tracking-tight ${hidden ? 'text-stone-400 line-through' : 'text-stone-900'}`}>
            {title}
          </h2>
          {count ? <span className="rounded-full bg-stone-100 px-2 py-0.5 text-sm font-medium text-stone-600">{count}</span> : null}
          {hidden ? <span className="text-sm font-medium text-stone-400">hidden from PDF</span> : null}
        </button>
        {movable && id !== 'contact' ? (
          <div className="flex items-center">
            <IconButton label="Move section up" disabled={index <= 0} onClick={() => update((d) => moveItem(d.settings.sectionOrder, index, -1))}>
              <ArrowUp />
            </IconButton>
            <IconButton label="Move section down" disabled={index < 0 || index >= order.length - 1} onClick={() => update((d) => moveItem(d.settings.sectionOrder, index, 1))}>
              <ArrowDown />
            </IconButton>
            <IconButton
              label={hidden ? 'Show section in PDF' : 'Hide section from PDF'}
              onClick={() =>
                update((d) => {
                  const h = d.settings.hiddenSections;
                  const i = h.indexOf(id);
                  if (i >= 0) h.splice(i, 1);
                  else h.push(id);
                })
              }
            >
              {hidden ? <EyeOff /> : <Eye />}
            </IconButton>
            {onDelete ? (
              <IconButton label="Delete section" tone="danger" onClick={onDelete}>
                <Trash />
              </IconButton>
            ) : null}
          </div>
        ) : null}
      </header>
      {!collapsed ? (
        <div id={`section-body-${id}`} className="space-y-4 border-t border-stone-100 px-5 pt-4 pb-5">
          {titleEditor}
          {description ? <p className="text-[13px] leading-relaxed text-stone-500">{description}</p> : null}
          {children}
        </div>
      ) : null}
    </section>
  );
}

export function EntryCard({ label, index, total, onMove, onRemove, children }: {
  label: string;
  index: number;
  total: number;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-stone-200/70 bg-page/70">
      <div className="flex items-center gap-1 border-b border-stone-200/70 py-1.5 pr-1.5 pl-4">
        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-stone-800">{label}</p>
        <IconButton label="Move up" disabled={index === 0} onClick={() => onMove(-1)}>
          <ArrowUp />
        </IconButton>
        <IconButton label="Move down" disabled={index === total - 1} onClick={() => onMove(1)}>
          <ArrowDown />
        </IconButton>
        <IconButton label="Remove" tone="danger" onClick={onRemove}>
          <Trash />
        </IconButton>
      </div>
      <div className="space-y-3 p-4">{children}</div>
    </div>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>;
}

/** Ask before removing something that has content. */
export function confirmRemove(what: string, hasContent: boolean): boolean {
  return !hasContent || window.confirm(`Remove this ${what}? This can't be undone.`);
}
