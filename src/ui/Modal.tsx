import { useEffect, useRef, type ReactNode } from 'react';

/** A native modal <dialog>: focus trapping, Escape to close and a backdrop for free. */
export function Modal({ open, onClose, labelledBy, size = 'md', children }: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  size?: 'md' | 'lg';
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={labelledBy}
      className={`m-auto max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-[24px] border border-stone-200/70 bg-card p-0 text-ink shadow-soft-lg backdrop:bg-stone-900/40 ${
        size === 'lg' ? 'w-[min(42rem,calc(100vw-2rem))]' : 'w-[min(32rem,calc(100vw-2rem))]'
      }`}
    >
      {open ? children : null}
    </dialog>
  );
}

export function ModalHeader({ id, icon, title, sub }: { id: string; icon?: ReactNode; title: string; sub?: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      {icon ? <span className="grid size-10 shrink-0 place-items-center rounded-2xl bg-stone-100 text-xl text-stone-900">{icon}</span> : null}
      <div className="min-w-0">
        <h2 id={id} className="text-lg font-bold tracking-tight text-stone-900">{title}</h2>
        {sub ? <p className="text-sm text-stone-500">{sub}</p> : null}
      </div>
    </div>
  );
}

export const btnPrimary = 'inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-white shadow-soft transition-colors hover:bg-primary-hover disabled:opacity-50';
export const btnSecondary = 'inline-flex h-10 items-center justify-center gap-2 rounded-full border border-stone-300 bg-card px-5 text-sm font-medium text-stone-800 transition-colors hover:border-stone-400 hover:bg-stone-50 disabled:opacity-50';
export const btnGhost = 'inline-flex h-10 items-center justify-center gap-2 rounded-full px-4 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50';
/* Compact buttons, for use inside cards. (Adding h-8 to the ones above doesn't work: their own height wins.) */
const btnSm = 'inline-flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-sm transition-colors disabled:opacity-50';
export const btnSmPrimary = `${btnSm} bg-primary font-semibold text-white shadow-soft hover:bg-primary-hover`;
export const btnSmSecondary = `${btnSm} border border-stone-300 bg-card font-medium text-stone-800 hover:border-stone-400 hover:bg-stone-50`;
export const btnSmGhost = `${btnSm} font-medium text-stone-700 hover:bg-stone-100`;
/** A round icon-only button. */
export const btnIcon = 'grid size-8 shrink-0 place-items-center rounded-full text-stone-600 transition-colors hover:bg-stone-100 hover:text-stone-900';
