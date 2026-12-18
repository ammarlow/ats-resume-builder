import { useEffect, useRef, useState } from 'react';
import { useUiStore } from '../../state/store';
import { Sparkles, X } from '../Icons';

/**
 * Full-screen overlay while AI is working. It is a modal <dialog>, so it sits
 * above any other open dialog and nothing behind it can be clicked or typed in.
 */
export function AiOverlay() {
  const busy = useUiStore((s) => s.aiBusy);
  const ref = useRef<HTMLDialogElement>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (busy && !d.open) d.showModal();
    if (!busy && d.open) d.close();
  }, [busy]);

  useEffect(() => {
    if (!busy) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(t);
  }, [busy]);

  const seconds = busy ? Math.max(0, Math.floor((now - busy.startedAt) / 1000)) : 0;
  const steps = busy?.steps.length ? busy.steps : [''];
  const step = steps[Math.min(steps.length - 1, Math.floor(seconds / 4))];

  return (
    <dialog
      ref={ref}
      aria-labelledby="ai-busy-title"
      aria-describedby="ai-busy-step"
      // Escape stops the request instead of hiding the overlay while work goes on.
      onCancel={(e) => {
        e.preventDefault();
        busy?.cancel();
      }}
      className="m-auto overflow-visible border-0 bg-transparent p-0 backdrop:bg-stone-900/60 backdrop:backdrop-blur-[2px]"
    >
      {busy ? (
        <div className="w-[min(24rem,calc(100vw-2rem))] rounded-[24px] bg-card px-6 pt-7 pb-5 text-center shadow-soft-lg">
          <div className="relative mx-auto size-16" aria-hidden="true">
            <span className="absolute inset-0 animate-spin rounded-full border-4 border-stone-200 border-t-primary" />
            <span className="absolute inset-0 grid place-items-center text-2xl text-stone-900"><Sparkles /></span>
          </div>
          <h2 id="ai-busy-title" className="mt-5 text-base font-semibold text-stone-900">{busy.title}</h2>
          <p id="ai-busy-step" className="mt-1 min-h-10 text-sm text-stone-600" aria-live="polite">{step}</p>
          <p className="mt-3 text-sm text-stone-400 tabular-nums">{seconds}s</p>
          <button
            type="button"
            onClick={busy.cancel}
            className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full border border-stone-300 px-4 text-sm font-medium text-stone-700 transition-colors hover:bg-stone-50"
          >
            <X /> Stop
          </button>
        </div>
      ) : null}
    </dialog>
  );
}
